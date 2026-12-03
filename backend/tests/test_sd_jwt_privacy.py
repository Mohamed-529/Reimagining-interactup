"""Cryptographic privacy & security tests for RFC-compliant SD-JWT Growth Passports."""

from __future__ import annotations

import base64
import json
import logging

import pytest
from httpx import AsyncClient

from app.core.security import (
    GrowthPassportAuthority,
    PassportVerificationError,
    decode_jwt_segment_unverified,
    passport_authority,
)
from app.db.mongodb import mongo_manager
from app.schemas.passport import PassportIssueRequest
from tests.auth_helpers import register_student_session, seed_role_session


def _sample_student_payload() -> PassportIssueRequest:
    return PassportIssueRequest(
        student_id="stu_ananya_2026",
        college_id="col_independent",
        display_alias="Ananya K.",
        fluency_tier="Keynote",
        streak_count=42,
        appreciation_points=1280,
        circle_badges=["Fluency Circle", "Startup Launchpad"],
        private_demerit_points=7,
        private_demerit_notes=["Confidential coaching note: missed Week 2 reflection"],
        private_email="ananya.private.pii@campus.edu",
    )


def _decode_all_disclosures(compact_sd_jwt: str) -> list[list[object]]:
    """Decode every base64url SD-JWT disclosure segment attached after the signed JWT."""
    parts = compact_sd_jwt.split("~")
    disclosures: list[list[object]] = []
    for segment in parts[1:]:
        if not segment:
            continue
        padding = "=" * (-len(segment) % 4)
        decoded = json.loads(base64.urlsafe_b64decode(f"{segment}{padding}").decode("utf-8"))
        assert isinstance(decoded, list)
        disclosures.append(decoded)
    return disclosures


def test_public_growth_passport_reveals_fluency_and_streak_while_hiding_demerits() -> None:
    """Prove fluency_tier and streak_count verify while private_demerit_points cannot be decoded."""
    authority = GrowthPassportAuthority()
    student = _sample_student_payload()

    _, full_sd_jwt = authority.issue_growth_passport(student)
    public_token, disclosed_keys = authority.create_public_presentation(
        full_sd_jwt=full_sd_jwt,
        disclose_claims=["fluency_tier", "streak_count", "appreciation_points"],
    )

    assert disclosed_keys == ["fluency_tier", "streak_count", "appreciation_points"]

    # 1. Cryptographic verification returns ONLY the selectively disclosed public claims
    verified = authority.verify_presentation(public_token)
    assert verified["verified"] is True
    assert verified["subject"] == "stu_ananya_2026"
    assert verified["college_id"] == "col_independent"
    assert verified["disclosed_claims"]["fluency_tier"] == "Keynote"
    assert verified["disclosed_claims"]["streak_count"] == 42
    assert verified["disclosed_claims"]["appreciation_points"] == 1280
    assert "private_demerit_points" not in verified["disclosed_claims"]
    assert "private_demerit_notes" not in verified["disclosed_claims"]
    assert "private_email" not in verified["disclosed_claims"]

    # 2. Raw JWT payload contains only salted SHA-256 digests (_sd), never plaintext private fields
    raw_jwt = public_token.split("~", maxsplit=1)[0]
    raw_payload = decode_jwt_segment_unverified(raw_jwt.split(".")[1])
    assert raw_payload["_sd_alg"] == "sha-256"
    assert isinstance(raw_payload["_sd"], list)
    assert len(raw_payload["_sd"]) >= 6  # public + private + RFC decoy digests
    assert "private_demerit_points" not in raw_payload
    assert "private_demerit_notes" not in raw_payload
    assert "private_email" not in raw_payload
    assert verified["hidden_digest_count"] >= 3

    # 3. Every disclosure attached to the public token is strictly in the public allowlist
    decoded_disclosures = _decode_all_disclosures(public_token)
    disclosed_claim_names = {entry[1] for entry in decoded_disclosures}
    assert disclosed_claim_names == {"fluency_tier", "streak_count", "appreciation_points"}

    # 4. Neither the private claim names nor secret values appear anywhere in the public token
    raw_lower = public_token.lower()
    decoded_dump = json.dumps({"payload": raw_payload, "disclosures": decoded_disclosures}).lower()
    for secret_fragment in (
        "private_demerit_points",
        "private_demerit_notes",
        "private_email",
        "confidential coaching note",
        "ananya.private.pii@campus.edu",
    ):
        assert secret_fragment not in raw_lower
        assert secret_fragment not in decoded_dump


def test_authority_refuses_to_disclose_private_demerit_points() -> None:
    """Defense-in-depth: security layer blocks presenting private_demerit_points."""
    authority = GrowthPassportAuthority()
    _, full_sd_jwt = authority.issue_growth_passport(_sample_student_payload())

    with pytest.raises(PassportVerificationError, match="private_demerit_points"):
        authority.create_public_presentation(
            full_sd_jwt=full_sd_jwt,
            disclose_claims=["fluency_tier", "private_demerit_points"],
        )


def test_tampered_sd_jwt_payload_fails_cryptographic_verification() -> None:
    """Modifying a single character in the signed JWT breaks ES256 signature validation."""
    authority = GrowthPassportAuthority()
    _, full_sd_jwt = authority.issue_growth_passport(_sample_student_payload())
    public_token, _ = authority.create_public_presentation(
        full_sd_jwt=full_sd_jwt,
        disclose_claims=["fluency_tier", "streak_count"],
    )

    parts = public_token.split("~")
    header, payload_b64, sig_b64 = parts[0].split(".")

    # Case 1: Tamper with a valid JSON payload claim (forging display_alias)
    forged_payload = decode_jwt_segment_unverified(payload_b64)
    forged_payload["display_alias"] = "Tampered Candidate"
    forged_b64 = (
        base64.urlsafe_b64encode(json.dumps(forged_payload).encode("utf-8"))
        .rstrip(b"=")
        .decode("ascii")
    )
    tampered_jwt = f"{header}.{forged_b64}.{sig_b64}"
    tampered_token = "~".join([tampered_jwt, *parts[1:]])

    with pytest.raises(PassportVerificationError):
        authority.verify_presentation(tampered_token)

    # Case 2: Corrupted base64 payload also raises PassportVerificationError cleanly
    corrupted_jwt = f"{header}.!!invalid!!.{sig_b64}"
    corrupted_token = "~".join([corrupted_jwt, *parts[1:]])
    with pytest.raises(PassportVerificationError):
        authority.verify_presentation(corrupted_token)


@pytest.mark.asyncio
async def test_api_end_to_end_passport_privacy_and_httponly_auth_session(
    async_client: AsyncClient,
) -> None:
    """Verify full authenticated HTTP flow: register -> mint -> recruiter verify -> zero leaks."""
    ctx = await seed_role_session(
        async_client,
        role="student",
        email="ananya.private.pii@campus.edu",
        display_alias="Ananya K.",
        private_demerit_points=7,
        private_demerit_notes=["Confidential coaching note: missed Week 2 reflection"],
    )

    mint_resp = await async_client.post(
        "/api/v1/students/me/passport/mint",
        headers=ctx["headers"],
    )
    assert mint_resp.status_code == 201

    # Verify security response headers
    assert mint_resp.headers.get("x-content-type-options") == "nosniff"
    assert mint_resp.headers.get("x-frame-options") == "DENY"

    minted = mint_resp.json()
    public_token: str = minted["public_presentation_token"]
    passport_id: str = minted["passport_id"]

    # Recruiter verifies public presentation token
    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": public_token},
    )
    assert verify_resp.status_code == 200
    verified = verify_resp.json()
    assert verified["verified"] is True
    assert verified["passport_id"] == passport_id
    assert verified["disclosed_claims"]["fluency_tier"] == "Foundations"
    assert verified["disclosed_claims"]["streak_count"] == 0
    assert "private_demerit_points" not in verified["disclosed_claims"]
    assert "private_email" not in verified["disclosed_claims"]

    # Even if someone extracts the sealed full SD-JWT from DB and submits it to verifier -> 401
    stored = await mongo_manager.get_passport_record(passport_id)
    assert stored is not None
    raw_holder_verify = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": stored["issuer_credential"]},
    )
    assert raw_holder_verify.status_code == 401

    # Public JWKS exposes ONLY public EC coordinates, never the private exponent 'd'
    jwks_resp = await async_client.get("/api/v1/passport/jwks")
    assert jwks_resp.status_code == 200
    jwk_entry = jwks_resp.json()["keys"][0]
    assert jwk_entry["kty"] == "EC"
    assert jwk_entry["crv"] == "P-256"
    assert "d" not in jwk_entry


@pytest.mark.asyncio
async def test_api_rejects_private_claim_presentation_and_strict_schema_violations(
    async_client: AsyncClient,
) -> None:
    """Pydantic v2 strict mode rejects unknown fields, type coercion, and private claim requests."""
    ctx = await register_student_session(
        async_client,
        email="strict.schema@campus.edu",
        display_alias="Strict Schema",
    )
    mint_resp = await async_client.post(
        "/api/v1/students/me/passport/mint",
        headers=ctx["headers"],
    )
    passport_id: str = mint_resp.json()["passport_id"]

    # Attempting to disclose private_demerit_points fails strict Literal validation (422)
    leak_attempt = await async_client.post(
        "/api/v1/passport/present",
        json={
            "passport_id": passport_id,
            "disclose_claims": ["fluency_tier", "private_demerit_points"],
        },
        headers=ctx["headers"],
    )
    assert leak_attempt.status_code == 422

    # Strict Pydantic v2 rejects implicit coercion & undeclared extra fields
    coercion_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze",
        json={"transcript_chunk": "hello world", "elapsed_seconds": "5.0"},
        headers=ctx["headers"],
    )
    assert coercion_resp.status_code == 422

    extra_resp = await async_client.post(
        "/api/v1/students/me/circles",
        json={"circle_id": "fluency-debates", "action": "join", "is_admin": True},
        headers=ctx["headers"],
    )
    assert extra_resp.status_code == 422


@pytest.mark.asyncio
async def test_cors_allows_configured_vercel_origin_and_blocks_untrusted_origin(
    async_client: AsyncClient,
) -> None:
    """CORS must allow configured origins and omit allow-origin for untrusted origins."""
    allowed_resp = await async_client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://interactup-nexus-3d.vercel.app",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed_resp.headers.get("access-control-allow-origin") == (
        "https://interactup-nexus-3d.vercel.app"
    )

    blocked_resp = await async_client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://untrusted-origin.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in blocked_resp.headers


@pytest.mark.asyncio
async def test_speaker_booth_enforces_slowapi_rate_limit(async_client: AsyncClient) -> None:
    """Verify SlowAPI enforces rate limiting on the authenticated AI Speaker Booth endpoint."""
    ctx = await register_student_session(
        async_client,
        email="ratelimit.booth@campus.edu",
        display_alias="Rate Limit",
    )
    sample_body = {
        "transcript_chunk": (
            "Our platform helps students build verifiable speaking fluency quickly."
        ),
        "elapsed_seconds": 5.0,
    }
    statuses: list[int] = []
    for _ in range(11):
        resp = await async_client.post(
            "/api/v1/speaker-booth/analyze",
            json=sample_body,
            headers=ctx["headers"],
        )
        statuses.append(resp.status_code)

    assert statuses[:10] == [200] * 10
    assert statuses[10] == 429


@pytest.mark.asyncio
async def test_negative_security_zero_demerit_leakage_in_logs_errors_and_frontend_responses(
    async_client: AsyncClient,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Negative security audit: private demerits NEVER leak into logs, 422s, or public APIs."""
    caplog.set_level(logging.DEBUG)
    private_email = "stu_privacy_audit.private.pii@campus.edu"
    ctx = await seed_role_session(
        async_client,
        role="student",
        email=private_email,
        display_alias="Audit Student",
        private_demerit_points=7,
        private_demerit_notes=[
            "Confidential coaching note: missed Week 2 reflection",
            "Internal mentor flag: paced above 185 WPM during initial warmup",
        ],
    )
    secret_fragments = (
        "private_demerit_points",
        "private_demerit_notes",
        "private_email",
        "confidential coaching note",
        "internal mentor flag",
        private_email,
    )

    # 1. Exercise every browser-facing endpoint and inspect every byte of HTTP responses
    state_resp = await async_client.get("/api/v1/students/me/state")
    circle_resp = await async_client.post(
        "/api/v1/students/me/circles",
        json={"circle_id": "wellness-circles", "action": "join"},
        headers=ctx["headers"],
    )
    streak_resp = await async_client.post(
        "/api/v1/students/me/streak/pause",
        headers=ctx["headers"],
    )
    sse_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Privacy audit pitch",
            "transcript": (
                "First, clear structured speech builds immediate recruiter confidence because "
                "selective disclosure cryptography proves verified fluency metrics while "
                "shielding every private coaching note safely behind salted digests."
            ),
            "duration_seconds": 12.0,
        },
        headers=ctx["headers"],
    )
    assert sse_resp.status_code == 200
    sessions = await mongo_manager.list_speaker_sessions(ctx["student_id"])
    assert len(sessions) == 1
    session_id = str(sessions[0]["session_id"])

    mint_resp = await async_client.post(
        "/api/v1/students/me/passport/mint",
        headers=ctx["headers"],
    )
    assert mint_resp.status_code == 201
    public_token: str = mint_resp.json()["public_presentation_token"]
    passport_id: str = mint_resp.json()["passport_id"]

    badge_mint_resp = await async_client.post(
        "/api/v1/speaker-booth/mint-badge",
        json={"session_id": session_id},
        headers=ctx["headers"],
    )
    assert badge_mint_resp.status_code == 201

    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": public_token},
    )
    jwks_resp = await async_client.get("/api/v1/passport/jwks")

    # 2. Trigger intentional 422 validation error with private_demerit_points input
    bad_validation_resp = await async_client.post(
        "/api/v1/passport/present",
        json={
            "passport_id": passport_id,
            "disclose_claims": ["fluency_tier", "private_demerit_points"],
        },
        headers=ctx["headers"],
    )
    assert bad_validation_resp.status_code == 422

    # 3. Trigger intentional 401 policy error by submitting a full holder token to verifier
    _, full_sd_jwt = passport_authority.issue_growth_passport(_sample_student_payload())
    policy_violation_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": full_sd_jwt},
    )
    assert policy_violation_resp.status_code == 401

    # 4. Assert ZERO leakage across ALL public/frontend/error HTTP response bodies
    audited_responses = (
        state_resp,
        circle_resp,
        streak_resp,
        sse_resp,
        mint_resp,
        badge_mint_resp,
        verify_resp,
        jwks_resp,
        bad_validation_resp,
        policy_violation_resp,
    )
    for response in audited_responses:
        body_lower = response.text.lower()
        for fragment in secret_fragments:
            assert fragment not in body_lower, (
                f"Leaked '{fragment}' in {response.request.method} {response.request.url.path}"
            )

    # 5. Prove global LogRecordFactory + PrivacyRedactionFilter scrub sensitive claims
    app_logger = logging.getLogger("app.security_audit")
    app_logger.warning(
        "Simulated debug trace private_demerit_points=7 "
        "private_demerit_notes=Confidential coaching note: leak %s",
        private_email,
    )
    captured_logs = caplog.text.lower()
    for fragment in secret_fragments:
        assert fragment not in captured_logs, f"Leaked '{fragment}' into server logs!"
