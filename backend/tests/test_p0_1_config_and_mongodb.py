"""Phase 1 P0-1 security tests: fail-fast config, MongoDB ping, 503 health, zero demo data."""

from __future__ import annotations

import asyncio
import json
import secrets
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient
from jwcrypto import jwk
from pydantic import SecretStr, ValidationError

from app.core.config import Settings
from app.core.security import GrowthPassportAuthority
from app.db.mongodb import (
    MongoManager,
    StorageUnavailableError,
    StudentAlreadyExistsError,
    mongo_manager,
)
from app.main import create_app
from tests.test_streak_persistence import _FakeMotorClient


def _valid_es256_private_jwk_json() -> str:
    key = jwk.JWK.generate(kty="EC", crv="P-256")
    return key.export_private()


def _valid_production_kwargs(**overrides: Any) -> dict[str, Any]:
    base: dict[str, Any] = {
        "_env_file": None,
        "environment": "production",
        "mongodb_uri": "mongodb+srv://prod-user:prod-pass@cluster0.example.mongodb.net/nexus",
        "mongodb_db_name": "interactup_nexus",
        "allow_in_memory_fallback": False,
        "session_secret": "prod-super-secret-value-with-over-32-characters-999",
        "allowed_origins": "https://interactup-nexus-3d.vercel.app",
        "public_frontend_url": "https://interactup-nexus-3d.vercel.app",
        "sd_jwt_issuer": "https://interactup-nexus-api.onrender.com",
        "sd_jwt_issuer_jwk_json": _valid_es256_private_jwk_json(),
        "cookie_secure": True,
        "cookie_samesite": "none",
    }
    base.update(overrides)
    return base


def test_valid_production_settings_and_secret_redaction_in_repr() -> None:
    """Valid production settings pass validation and never leak secrets in repr()."""
    kwargs = _valid_production_kwargs()
    settings = Settings(**kwargs)

    assert settings.environment == "production"
    assert settings.allow_in_memory_fallback is False
    assert settings.effective_cookie_secure is True

    rendered = repr(settings)
    assert kwargs["session_secret"] not in rendered
    assert kwargs["mongodb_uri"] not in rendered
    assert '"d"' not in rendered


@pytest.mark.parametrize(
    ("override", "expected_fragment"),
    [
        ({"mongodb_uri": ""}, "MONGODB_URI"),
        ({"mongodb_uri": "http://not-mongo.example"}, "mongodb://"),
        ({"sd_jwt_issuer_jwk_json": ""}, "SD_JWT_ISSUER_JWK_JSON"),
        ({"sd_jwt_issuer_jwk_json": "not-json"}, "valid JSON"),
        (
            {"sd_jwt_issuer_jwk_json": jwk.JWK.generate(kty="EC", crv="P-256").export_public()},
            "private key component",
        ),
        (
            {"sd_jwt_issuer_jwk_json": jwk.JWK.generate(kty="EC", crv="P-384").export_private()},
            "EC P-256",
        ),
        (
            {"sd_jwt_issuer_jwk_json": jwk.JWK.generate(kty="RSA", size=2048).export_private()},
            "EC P-256",
        ),
        (
            {
                "sd_jwt_issuer_jwk_json": json.dumps(
                    {
                        **json.loads(jwk.JWK.generate(kty="EC", crv="P-256").export_private()),
                        "alg": "RS256",
                    }
                )
            },
            "ES256",
        ),
        (
            {
                "sd_jwt_issuer_jwk_json": json.dumps(
                    {
                        **json.loads(jwk.JWK.generate(kty="EC", crv="P-256").export_private()),
                        "use": "enc",
                    }
                )
            },
            "sig",
        ),
        ({"session_secret": ""}, "SESSION_SECRET"),
        ({"session_secret": "too-short-31-chars-12345678901"}, "32"),
        ({"session_secret": "   short-even-with-spaces   "}, "32"),
        ({"allow_in_memory_fallback": True}, "ALLOW_IN_MEMORY_FALLBACK"),
        ({"cookie_secure": False}, "COOKIE_SECURE"),
        ({"allowed_origins": "http://insecure.example.com"}, "HTTPS"),
        ({"public_frontend_url": "http://insecure.example.com"}, "HTTPS"),
        ({"sd_jwt_issuer": "https://api.interactup-nexus.local"}, "non-local HTTPS"),
    ],
)
def test_production_settings_fail_fast_on_insecure_or_missing_values(
    override: dict[str, Any],
    expected_fragment: str,
) -> None:
    """Production configuration MUST reject missing/weak secrets, fallback, and non-ES256 JWKs."""
    with pytest.raises(ValidationError, match=expected_fragment):
        Settings(**_valid_production_kwargs(**override))


def test_dev_and_test_require_explicit_in_memory_opt_in_and_valid_session_secret() -> None:
    """Dev/test reject empty MongoDB URI unless ALLOW_IN_MEMORY_FALLBACK=true is explicitly set."""
    valid_dev_secret = secrets.token_urlsafe(32)
    short_secret = "x" * 10
    with pytest.raises(ValidationError, match="ALLOW_IN_MEMORY_FALLBACK"):
        Settings(
            _env_file=None,
            environment="development",
            mongodb_uri="",
            allow_in_memory_fallback=False,
            session_secret=valid_dev_secret,
        )

    with pytest.raises(ValidationError, match="SESSION_SECRET"):
        Settings(
            _env_file=None,
            environment="test",
            mongodb_uri="",
            allow_in_memory_fallback=True,
            session_secret=short_secret,
        )

    explicit_dev = Settings(
        _env_file=None,
        environment="development",
        mongodb_uri="",
        allow_in_memory_fallback=True,
        session_secret=valid_dev_secret,
    )
    assert explicit_dev.allow_in_memory_fallback is True
    assert isinstance(explicit_dev.session_secret, SecretStr)


def test_authority_refuses_ephemeral_key_in_production_defense_in_depth() -> None:
    """Even if Settings were bypassed, GrowthPassportAuthority refuses ephemeral keys in prod."""
    prod_settings = Settings.model_construct(
        environment="production",
        sd_jwt_issuer="https://api.example.com",
        sd_jwt_issuer_jwk_json="",
        sd_jwt_ttl_seconds=3600,
    )
    with pytest.raises(ValueError, match="Ephemeral ES256 signing keys are prohibited"):
        GrowthPassportAuthority(settings=prod_settings)


@pytest.mark.asyncio
async def test_mongodb_connect_pings_on_startup_and_fails_fast_without_memory_fallback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Startup connect() must execute ping and fail fast on error without falling back."""
    failing_client = _FakeMotorClient(fail_ping=True)
    manager = MongoManager()
    monkeypatch.setattr(manager, "_create_client", lambda _uri: failing_client)

    with pytest.raises(StorageUnavailableError, match="startup connectivity check failed"):
        await manager.connect(
            mongodb_uri="mongodb://unreachable-host:27017",
            db_name="interactup_nexus",
            environment="production",
            allow_in_memory_fallback=False,
        )

    assert failing_client.admin.ping_count == 1
    assert failing_client.closed is True
    assert manager.is_connected is False
    assert manager.in_memory_enabled is False
    assert manager.storage_backend == "mongodb-unavailable"

    with pytest.raises(StorageUnavailableError):
        await manager.get_student_vault("stu_any")


@pytest.mark.asyncio
async def test_mongodb_connect_prohibits_in_memory_fallback_in_production() -> None:
    """MongoManager.connect rejects production in-memory fallback even when called directly."""
    manager = MongoManager()
    with pytest.raises(StorageUnavailableError, match="prohibited in production"):
        await manager.connect(
            mongodb_uri="",
            db_name="interactup_nexus",
            environment="production",
            allow_in_memory_fallback=True,
        )
    assert manager.in_memory_enabled is False


@pytest.mark.asyncio
async def test_health_endpoint_returns_503_when_production_mongodb_unavailable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /api/v1/health must return 503 when production MongoDB is disconnected or ping fails."""
    prod_settings = Settings(**_valid_production_kwargs())
    prod_app = create_app(settings_override=prod_settings)

    # Case 1: Disconnected in production -> 503 unavailable
    await mongo_manager.disconnect()
    async with AsyncClient(
        transport=ASGITransport(app=prod_app),
        base_url="http://testserver",
    ) as client:
        down_resp = await client.get("/api/v1/health")
        assert down_resp.status_code == 503
        down_body = down_resp.json()
        assert down_body["status"] == "unavailable"
        assert down_body["mongodb_connected"] is False
        assert down_body["storage_backend"] == "mongodb-unavailable"

        # Case 2: Connected and ping succeeds -> 200 ok
        fake_client = _FakeMotorClient(fail_ping=False)
        monkeypatch.setattr(mongo_manager, "_create_client", lambda _uri: fake_client)
        await mongo_manager.connect(
            mongodb_uri=prod_settings.mongodb_uri,
            db_name=prod_settings.mongodb_db_name,
            environment="production",
            allow_in_memory_fallback=False,
        )
        ok_resp = await client.get("/api/v1/health")
        assert ok_resp.status_code == 200
        ok_body = ok_resp.json()
        assert ok_body["status"] == "ok"
        assert ok_body["mongodb_connected"] is True
        assert ok_body["storage_backend"] == "mongodb-motor"

        # Case 3: Runtime outage where ping suddenly fails -> 503 unavailable
        fake_client.admin.should_fail = True
        outage_resp = await client.get("/api/v1/health")
        assert outage_resp.status_code == 503
        outage_body = outage_resp.json()
        assert outage_body["status"] == "unavailable"
        assert outage_body["mongodb_connected"] is False

        # Case 4: Storage guard blocks route requests with 503 when disconnected
        await mongo_manager.disconnect()
        blocked_state = await client.get("/api/v1/students/stu_prod_check/state")
        assert blocked_state.status_code == 503


@pytest.mark.asyncio
async def test_no_automatic_fabricated_demo_profiles_on_unknown_students(
    async_client: AsyncClient,
) -> None:
    """Unknown student IDs return 404 across all student & speaker routes (zero demo creation)."""
    unknown = "stu_does_not_exist"

    assert (await async_client.get(f"/api/v1/students/{unknown}/state")).status_code == 404
    assert (
        await async_client.post(
            f"/api/v1/students/{unknown}/circles",
            json={"circle_id": "fluency-debates", "action": "join"},
        )
    ).status_code == 404
    assert (
        await async_client.post(
            f"/api/v1/students/{unknown}/streak",
            json={"outcome": "win"},
        )
    ).status_code == 404
    assert (await async_client.post(f"/api/v1/students/{unknown}/passport/mint")).status_code == 404
    assert (
        await async_client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "student_id": unknown,
                "topic": "Pitch without profile",
                "transcript": "This should return 404 before streaming any diagnostics.",
                "duration_seconds": 10.0,
            },
        )
    ).status_code == 404
    assert (
        await async_client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={
                "student_id": unknown,
                "fluency_tier": "Foundations",
                "clarity_score": 80,
                "confidence_score": 80,
                "wpm": 130.0,
            },
        )
    ).status_code == 404

    # Confirm zero phantom records were created in storage
    assert await mongo_manager.get_student_vault(unknown) is None


@pytest.mark.asyncio
async def test_clean_student_profile_has_zero_fabricated_achievements_or_demerits(
    async_client: AsyncClient,
) -> None:
    """Newly created student starts cleanly at 0/Foundations/Warmup with empty circles & badges."""
    student_id = "stu_clean_onboard"
    created = await mongo_manager.create_student_profile(
        student_id=student_id,
        display_alias="Zoya N.",
    )
    assert created["display_alias"] == "Zoya N."
    assert created["joined_circles"] == []
    assert created["earned_badges"] == []
    assert created["fluency_tier"] == "Foundations"
    assert created["streak_count"] == 0
    assert created["rank_tier"] == "Warmup"
    assert created["appreciation_points"] == 0
    assert created["private_demerit_points"] == 0
    assert created["private_demerit_notes"] == []
    assert created["private_email"] is None

    with pytest.raises(StudentAlreadyExistsError):
        await mongo_manager.create_student_profile(student_id=student_id, display_alias="Dup")

    # Minting passport with zero joined circles must NOT fabricate 'Fluency Debates'
    mint_resp = await async_client.post(f"/api/v1/students/{student_id}/passport/mint")
    assert mint_resp.status_code == 201
    minted = mint_resp.json()
    assert minted["streak_count"] == 0
    assert minted["appreciation_points"] == 0
    assert minted["fluency_tier"] == "Foundations"
    assert minted["circle_badges"] == []

    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": minted["public_presentation_token"]},
    )
    assert verify_resp.status_code == 200
    assert verify_resp.json()["display_alias"] == "Zoya N."
    assert verify_resp.json()["disclosed_claims"]["circle_badges"] == []


@pytest.mark.asyncio
async def test_concurrent_atomic_updates_preserve_all_disjoint_fields(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Concurrent circle join, streak win, badge award, and speaker session never clobber fields."""
    fake_client = _FakeMotorClient()
    manager = MongoManager()
    monkeypatch.setattr(manager, "_create_client", lambda _uri: fake_client)

    await manager.connect(
        mongodb_uri="mongodb://localhost:27017",
        db_name="interactup_atomic",
        environment="production",
        allow_in_memory_fallback=False,
    )
    await manager.create_student_profile(student_id="stu_atomic", display_alias="Kabir R.")

    await asyncio.gather(
        manager.update_student_circle("stu_atomic", "startup-launchpad", "join"),
        manager.update_student_circle("stu_atomic", "mind-nutrients", "join"),
        manager.record_streak_outcome("stu_atomic", "win"),
        manager.record_earned_badge("stu_atomic", "Speaker Booth · Persuasive (91% Clarity)"),
        manager.record_speaker_session(
            student_id="stu_atomic",
            topic="Atomic concurrency check",
            wpm=138.0,
            filler_count=1,
            clarity_score=91,
            confidence_score=89,
            confidence_tier="Persuasive",
            latency_ms=9.5,
        ),
    )

    final_state = await manager.get_student_public_state("stu_atomic")
    assert set(final_state["joined_circles"]) == {"startup-launchpad", "mind-nutrients"}
    assert final_state["streak_count"] == 1
    assert final_state["appreciation_points"] == 35 + 89
    assert final_state["completed_sessions"] == 1
    assert final_state["fluency_tier"] == "Persuasive"
    assert final_state["earned_badges"] == ["Speaker Booth · Persuasive (91% Clarity)"]


@pytest.mark.asyncio
async def test_app_lifespan_fails_fast_when_production_mongodb_ping_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """FastAPI startup lifespan aborts immediately if production MongoDB ping fails."""
    prod_settings = Settings(**_valid_production_kwargs())
    prod_app = create_app(settings_override=prod_settings)
    failing_client = _FakeMotorClient(fail_ping=True)
    monkeypatch.setattr(mongo_manager, "_create_client", lambda _uri: failing_client)

    with pytest.raises(StorageUnavailableError, match="startup connectivity check failed"):
        async with prod_app.router.lifespan_context(prod_app):
            pass

    assert failing_client.admin.ping_count == 1
    assert failing_client.closed is True
    assert mongo_manager.in_memory_enabled is False


@pytest.mark.asyncio
async def test_health_endpoint_dev_in_memory_and_disabled_fallback(
    async_client: AsyncClient,
) -> None:
    """Dev/test health returns 200 when in-memory fallback is active, 503 when storage is off."""
    ok_resp = await async_client.get("/api/v1/health")
    assert ok_resp.status_code == 200
    assert ok_resp.json()["status"] == "ok"
    assert ok_resp.json()["storage_backend"] == "in-memory-fallback"

    await mongo_manager.disconnect()
    down_resp = await async_client.get("/api/v1/health")
    assert down_resp.status_code == 503
    assert down_resp.json()["status"] == "unavailable"
    assert down_resp.json()["storage_backend"] == "mongodb-unavailable"
