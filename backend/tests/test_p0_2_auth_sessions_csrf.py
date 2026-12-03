"""Phase 1 P0-2 security tests: Argon2id auth, server-side sessions, CSRF & RBAC guards."""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated

import pytest
from fastapi import Depends, FastAPI
from httpx import ASGITransport, AsyncClient
from jwcrypto import jwk

from app.core.auth import (
    AuthenticatedUser,
    hash_password,
    hash_session_token,
    require_roles,
    verify_password,
)
from app.core.config import Settings, get_settings
from app.db.mongodb import MongoManager, UserAlreadyExistsError, mongo_manager
from app.main import create_app
from tests.test_streak_persistence import _FakeMotorClient

_ADMIN_CSRF_GUARD = require_roles("college_admin", "platform_admin", require_csrf=True)


def _strong_pw() -> str:
    return f"Nexus!Auth-{secrets.token_hex(8)}"


def _trusted_origin() -> str:
    return "http://localhost:5173"


@pytest.mark.asyncio
async def test_register_creates_argon2id_user_clean_student_profile_and_hashed_session(
    async_client: AsyncClient,
) -> None:
    """Registering creates Argon2id user, 0-state student profile, and hashed server session."""
    pw = _strong_pw()
    resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": "Aarav.Sharma@IITD.AC.IN",
            "password": pw,
            "display_alias": "Aarav Sharma",
        },
    )
    assert resp.status_code == 201
    body = resp.json()

    # Public response has normalized email, student role, no password_hash or private demerits
    assert body["user"]["email"] == "aarav.sharma@iitd.ac.in"
    assert body["user"]["display_alias"] == "Aarav Sharma"
    assert body["user"]["role"] == "student"
    assert body["user"]["student_id"].startswith("stu_")
    assert "password" not in resp.text.lower()
    assert "private_demerit" not in resp.text.lower()

    # Hardened HttpOnly session cookie + paired double-submit CSRF cookie
    set_cookies = resp.headers.get_list("set-cookie")
    session_cookie_hdr = next(h for h in set_cookies if h.startswith("interactup_session="))
    csrf_cookie_hdr = next(h for h in set_cookies if h.startswith("interactup_csrf="))
    assert "httponly" in session_cookie_hdr.lower()
    assert "secure" in session_cookie_hdr.lower()
    assert "samesite=lax" in session_cookie_hdr.lower()
    assert "httponly" not in csrf_cookie_hdr.lower()

    raw_session_token = resp.cookies.get("interactup_session")
    raw_csrf_token = resp.cookies.get("interactup_csrf")
    assert raw_session_token is not None and len(raw_session_token) >= 32
    assert raw_csrf_token == body["csrf_token"]

    # Stored user has real Argon2id hash (never plaintext password)
    stored_user = await mongo_manager.get_user_by_email("aarav.sharma@iitd.ac.in")
    assert stored_user is not None
    assert stored_user["password_hash"].startswith("$argon2id$")
    assert pw not in str(stored_user)
    assert verify_password(pw, stored_user["password_hash"]) is True
    assert verify_password("wrong-password-12345", stored_user["password_hash"]) is False

    # Server-side session stores ONLY keyed HMAC hashes, never raw tokens
    assert raw_session_token not in mongo_manager._memory_auth_sessions
    expected_hash = hash_session_token(raw_session_token, get_settings())
    stored_session = mongo_manager._memory_auth_sessions.get(expected_hash)
    assert stored_session is not None
    assert raw_session_token not in str(stored_session)
    assert raw_csrf_token not in str(stored_session)
    assert stored_session["user_id"] == body["user"]["user_id"]

    # Clean 0-state student profile provisioned automatically (zero fabricated demo data)
    student_state = await mongo_manager.get_student_public_state(body["user"]["student_id"])
    assert student_state["display_alias"] == "Aarav Sharma"
    assert student_state["streak_count"] == 0
    assert student_state["appreciation_points"] == 0
    assert student_state["fluency_tier"] == "Foundations"
    assert student_state["rank_tier"] == "Warmup"
    assert student_state["joined_circles"] == []
    assert student_state["earned_badges"] == []

    # GET /auth/me resolves exact authenticated user from session cookie
    me_resp = await async_client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["user_id"] == body["user"]["user_id"]
    assert me_resp.json()["student_id"] == body["user"]["student_id"]


@pytest.mark.asyncio
async def test_login_rotates_session_and_rejects_invalid_or_inactive_accounts(
    async_client: AsyncClient,
) -> None:
    """Login normalizes email case, rotates session, and hides account existence."""
    pw = _strong_pw()
    reg_resp = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "priya@campus.edu", "password": pw, "display_alias": "Priya N."},
    )
    assert reg_resp.status_code == 201
    initial_cookie = reg_resp.cookies.get("interactup_session")

    # Wrong password and unknown email produce identical 401 error messages
    bad_pw_resp = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "priya@campus.edu", "password": "incorrect-password-999"},
    )
    unknown_email_resp = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@campus.edu", "password": pw},
    )
    assert bad_pw_resp.status_code == 401
    assert unknown_email_resp.status_code == 401
    assert bad_pw_resp.json()["detail"] == unknown_email_resp.json()["detail"]

    # Valid login with mixed-case email issues a brand-new session token
    login_resp = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "PRIYA@CAMPUS.EDU", "password": pw},
    )
    assert login_resp.status_code == 200
    rotated_cookie = login_resp.cookies.get("interactup_session")
    assert rotated_cookie is not None
    assert rotated_cookie != initial_cookie

    # Disabled account cannot authenticate or use existing session
    user_id = reg_resp.json()["user"]["user_id"]
    mongo_manager._memory_users[user_id]["status"] = "disabled"
    disabled_login = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "priya@campus.edu", "password": pw},
    )
    assert disabled_login.status_code == 401
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_register_rejects_duplicate_email_weak_password_and_role_escalation(
    async_client: AsyncClient,
) -> None:
    """Reject duplicate emails (409), weak passwords (422), and role self-assignment (422)."""
    pw = _strong_pw()
    first = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "dev@campus.edu", "password": pw, "display_alias": "Dev K."},
    )
    assert first.status_code == 201

    dup = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "DEV@CAMPUS.EDU", "password": pw, "display_alias": "Dev Clone"},
    )
    assert dup.status_code == 409

    # Weak / short password rejected cleanly without echoing secret
    weak_input = secrets.token_hex(4)
    weak_resp = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "weak@campus.edu", "password": weak_input, "display_alias": "Weak"},
    )
    assert weak_resp.status_code == 422
    assert weak_input not in weak_resp.text

    # Privilege escalation via extra 'role' or 'college_id' field rejected by extra="forbid"
    esc_resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "email": "attacker@campus.edu",
            "password": pw,
            "display_alias": "Attacker",
            "role": "platform_admin",
        },
    )
    assert esc_resp.status_code == 422


@pytest.mark.asyncio
async def test_unauthenticated_expired_revoked_and_tampered_sessions_rejected(
    async_client: AsyncClient,
) -> None:
    """Missing, tampered, raw passport_id, expired, or logged-out cookies all return 401."""
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401
    assert (await async_client.post("/api/v1/auth/logout")).status_code == 401

    # Tampered or raw passport_id cookie must fail
    async_client.cookies.set("interactup_session", "gp_raw_passport_id_not_a_real_session")
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401
    async_client.cookies.clear()

    # Register & verify active session
    pw = _strong_pw()
    reg = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "sana@campus.edu", "password": pw, "display_alias": "Sana M."},
    )
    assert reg.status_code == 201
    csrf_token = reg.json()["csrf_token"]
    raw_session = reg.cookies.get("interactup_session")
    assert raw_session is not None
    token_hash = hash_session_token(raw_session, get_settings())

    # Simulate session expiration -> must fail immediately even before TTL sweep
    mongo_manager._memory_auth_sessions[token_hash]["expires_at"] = datetime.now(UTC) - timedelta(
        seconds=5
    )
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401

    # Restore active expiry, then logout cleanly and prove replaying the old cookie fails (401)
    mongo_manager._memory_auth_sessions[token_hash]["expires_at"] = datetime.now(UTC) + timedelta(
        hours=1
    )
    assert (await async_client.get("/api/v1/auth/me")).status_code == 200

    logout_resp = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": _trusted_origin(), "X-CSRF-Token": csrf_token},
    )
    assert logout_resp.status_code == 200
    assert logout_resp.json() == {"logged_out": True}

    # Replay the previously valid cookie -> strictly rejected (revoked server-side)
    async_client.cookies.set("interactup_session", raw_session)
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_logout_all_revokes_multiple_concurrent_sessions(
    async_client: AsyncClient,
) -> None:
    """POST /api/v1/auth/logout-all invalidates every device session for the user."""
    pw = _strong_pw()
    reg = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "multi@campus.edu", "password": pw, "display_alias": "Multi User"},
    )
    session_one = reg.cookies.get("interactup_session")
    assert session_one is not None

    login2 = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "multi@campus.edu", "password": pw},
    )
    session_two = login2.cookies.get("interactup_session")
    csrf_two = login2.json()["csrf_token"]
    assert session_two is not None and session_two != session_one

    # Revoke all sessions via session two
    revoke_all = await async_client.post(
        "/api/v1/auth/logout-all",
        headers={"Origin": _trusted_origin(), "X-CSRF-Token": csrf_two},
    )
    assert revoke_all.status_code == 200

    # Both session one and session two are now rejected
    async_client.cookies.set("interactup_session", session_one)
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401
    async_client.cookies.set("interactup_session", session_two)
    assert (await async_client.get("/api/v1/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_csrf_blocks_missing_mismatched_cookie_tossed_and_untrusted_origin(
    async_client: AsyncClient,
) -> None:
    """Authenticated mutations require trusted Origin/Referer + session-bound X-CSRF-Token."""
    pw = _strong_pw()
    reg = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "csrf@campus.edu", "password": pw, "display_alias": "CSRF Guard"},
    )
    csrf_token = reg.json()["csrf_token"]

    # 1. Missing X-CSRF-Token header -> 403
    missing_hdr = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": _trusted_origin()},
    )
    assert missing_hdr.status_code == 403

    # 2. Mismatched X-CSRF-Token header -> 403
    mismatch = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": _trusted_origin(), "X-CSRF-Token": "wrong-csrf-token-value"},
    )
    assert mismatch.status_code == 403

    # 3. Untrusted Origin even with valid CSRF token -> 403
    bad_origin = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": "https://evil-attacker.example", "X-CSRF-Token": csrf_token},
    )
    assert bad_origin.status_code == 403

    # 4. Untrusted Referer when Origin omitted -> 403
    bad_referer = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Referer": "https://evil-attacker.example/form", "X-CSRF-Token": csrf_token},
    )
    assert bad_referer.status_code == 403

    # 5. Subdomain cookie-tossing attack (matching forged header + forged cookie) -> 403
    forged_csrf = secrets.token_urlsafe(32)
    async_client.cookies.set("interactup_csrf", forged_csrf)
    cookie_toss = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": _trusted_origin(), "X-CSRF-Token": forged_csrf},
    )
    assert cookie_toss.status_code == 403

    # 6. Restore genuine CSRF cookie + trusted Origin -> 200 OK
    async_client.cookies.set("interactup_csrf", csrf_token)
    ok_logout = await async_client.post(
        "/api/v1/auth/logout",
        headers={"Origin": _trusted_origin(), "X-CSRF-Token": csrf_token},
    )
    assert ok_logout.status_code == 200


@pytest.mark.asyncio
async def test_csrf_requires_origin_header_in_production_samesite_none() -> None:
    """In production (SameSite=None), authenticated mutations without Origin/Referer return 403."""
    prod_settings = Settings(
        _env_file=None,
        environment="production",
        mongodb_uri="mongodb+srv://prod:pass@cluster0.example.mongodb.net/nexus",
        allow_in_memory_fallback=False,
        session_secret=secrets.token_urlsafe(36),
        allowed_origins="https://interactup-nexus-3d.vercel.app",
        public_frontend_url="https://interactup-nexus-3d.vercel.app",
        sd_jwt_issuer="https://interactup-nexus-api.onrender.com",
        sd_jwt_issuer_jwk_json=jwk.JWK.generate(kty="EC", crv="P-256").export_private(),
        cookie_secure=True,
        cookie_samesite="none",
    )
    prod_app = create_app(settings_override=prod_settings)

    # Seed user & session directly via in-memory test harness while testing prod CSRF policy
    pw = _strong_pw()
    user_doc = await mongo_manager.create_user(
        user_id="usr_prod_csrf",
        email="prod@campus.edu",
        display_alias="Prod Student",
        password_hash=hash_password(pw),
        role="student",
        student_id="stu_prod_csrf",
    )
    raw_sess = secrets.token_urlsafe(32)
    raw_csrf = secrets.token_urlsafe(32)
    await mongo_manager.create_auth_session(
        session_id="sess_prod_csrf",
        token_hash=hash_session_token(raw_sess, prod_settings),
        csrf_token_hash=hash_session_token(raw_csrf, prod_settings),
        user_id=user_doc["user_id"],
        role="student",
        college_id=None,
        student_id="stu_prod_csrf",
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )

    async with AsyncClient(
        transport=ASGITransport(app=prod_app),
        base_url="https://interactup-nexus-api.onrender.com",
    ) as client:
        client.cookies.set("interactup_session", raw_sess)
        client.cookies.set("interactup_csrf", raw_csrf)

        no_origin = await client.post(
            "/api/v1/auth/logout",
            headers={"X-CSRF-Token": raw_csrf},
        )
        assert no_origin.status_code == 403

        with_origin = await client.post(
            "/api/v1/auth/logout",
            headers={
                "Origin": "https://interactup-nexus-3d.vercel.app",
                "X-CSRF-Token": raw_csrf,
            },
        )
        assert with_origin.status_code == 200


@pytest.mark.asyncio
async def test_require_roles_guard_enforces_rbac_matrix() -> None:
    """require_roles blocks unauthenticated (401), wrong roles (403), and missing CSRF (403)."""
    rbac_app = FastAPI()
    rbac_app.state.settings = get_settings()

    @rbac_app.post("/admin-only")
    async def admin_only_route(
        user: Annotated[AuthenticatedUser, Depends(_ADMIN_CSRF_GUARD)],
    ) -> dict[str, str]:
        return {"role": user.role, "user_id": user.user_id}

    pw = _strong_pw()
    role_tokens: dict[str, tuple[str, str]] = {}
    for role in ("student", "recruiter", "college_admin", "platform_admin"):
        uid = f"usr_{role}"
        await mongo_manager.create_user(
            user_id=uid,
            email=f"{role}@campus.edu",
            display_alias=f"User {role}",
            password_hash=hash_password(pw),
            role=role,
        )
        raw_sess = secrets.token_urlsafe(32)
        raw_csrf = secrets.token_urlsafe(32)
        await mongo_manager.create_auth_session(
            session_id=f"sess_{role}",
            token_hash=hash_session_token(raw_sess, get_settings()),
            csrf_token_hash=hash_session_token(raw_csrf, get_settings()),
            user_id=uid,
            role=role,
            college_id=None,
            student_id=None,
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
        role_tokens[role] = (raw_sess, raw_csrf)

    async with AsyncClient(
        transport=ASGITransport(app=rbac_app),
        base_url="https://testserver",
    ) as client:
        # Unauthenticated -> 401
        assert (await client.post("/admin-only")).status_code == 401

        # Student & Recruiter -> 403
        for denied_role in ("student", "recruiter"):
            sess, csrf = role_tokens[denied_role]
            client.cookies.set("interactup_session", sess)
            client.cookies.set("interactup_csrf", csrf)
            resp = await client.post(
                "/admin-only",
                headers={"Origin": _trusted_origin(), "X-CSRF-Token": csrf},
            )
            assert resp.status_code == 403

        # College Admin without CSRF -> 403; with CSRF -> 200
        ca_sess, ca_csrf = role_tokens["college_admin"]
        client.cookies.set("interactup_session", ca_sess)
        client.cookies.set("interactup_csrf", ca_csrf)
        assert (
            await client.post("/admin-only", headers={"Origin": _trusted_origin()})
        ).status_code == 403
        ok_ca = await client.post(
            "/admin-only",
            headers={"Origin": _trusted_origin(), "X-CSRF-Token": ca_csrf},
        )
        assert ok_ca.status_code == 200
        assert ok_ca.json()["role"] == "college_admin"

        # Platform Admin with CSRF -> 200
        pa_sess, pa_csrf = role_tokens["platform_admin"]
        client.cookies.set("interactup_session", pa_sess)
        client.cookies.set("interactup_csrf", pa_csrf)
        ok_pa = await client.post(
            "/admin-only",
            headers={"Origin": _trusted_origin(), "X-CSRF-Token": pa_csrf},
        )
        assert ok_pa.status_code == 200
        assert ok_pa.json()["role"] == "platform_admin"


@pytest.mark.asyncio
async def test_auth_endpoints_enforce_slowapi_rate_limits(async_client: AsyncClient) -> None:
    """SlowAPI throttles /auth/register (5/min) and /auth/login (10/min) with HTTP 429."""
    pw = _strong_pw()
    reg_statuses: list[int] = []
    for idx in range(6):
        resp = await async_client.post(
            "/api/v1/auth/register",
            json={
                "email": f"rate{idx}@campus.edu",
                "password": pw,
                "display_alias": f"Rate {idx}",
            },
        )
        reg_statuses.append(resp.status_code)
    assert reg_statuses[:5] == [201] * 5
    assert reg_statuses[5] == 429

    login_statuses: list[int] = []
    for _ in range(11):
        resp = await async_client.post(
            "/api/v1/auth/login",
            json={"email": "rate0@campus.edu", "password": "wrong-password-123"},
        )
        login_statuses.append(resp.status_code)
    assert login_statuses[:10] == [401] * 10
    assert login_statuses[10] == 429


@pytest.mark.asyncio
async def test_motor_auth_collections_indexes_and_session_lifecycle(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify MongoManager creates users/sessions unique + TTL indexes and revokes sessions."""
    fake_client = _FakeMotorClient()
    manager = MongoManager()
    monkeypatch.setattr(manager, "_create_client", lambda _uri: fake_client)

    await manager.connect(
        mongodb_uri="mongodb://localhost:27017",
        db_name="interactup_auth_test",
        environment="production",
        allow_in_memory_fallback=False,
    )
    fake_db = fake_client["interactup_auth_test"]

    user_idx_names = {idx["name"] for idx in fake_db["users"].indexes}
    assert {"uq_users_user_id", "uq_users_email", "idx_users_college_role"}.issubset(user_idx_names)

    session_indexes = {idx["name"]: idx for idx in fake_db["sessions"].indexes}
    assert {"uq_sessions_token_hash", "ttl_sessions_expires_at", "idx_sessions_user_id"}.issubset(
        session_indexes.keys()
    )
    assert session_indexes["ttl_sessions_expires_at"]["kwargs"].get("expireAfterSeconds") == 0

    pw_hash = hash_password(_strong_pw())
    await manager.create_user(
        user_id="usr_m1",
        email="MotorUser@Campus.Edu",
        display_alias="Motor User",
        password_hash=pw_hash,
        role="student",
        student_id="stu_m1",
    )
    with pytest.raises(UserAlreadyExistsError):
        await manager.create_user(
            user_id="usr_m2",
            email="motoruser@campus.edu",
            display_alias="Dup User",
            password_hash=pw_hash,
            role="student",
        )

    sample_token_hash = secrets.token_hex(32)
    sample_csrf_hash = secrets.token_hex(32)
    await manager.create_auth_session(
        session_id="sess_m1",
        token_hash=sample_token_hash,
        csrf_token_hash=sample_csrf_hash,
        user_id="usr_m1",
        role="student",
        college_id=None,
        student_id="stu_m1",
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    active = await manager.get_active_auth_session_by_token_hash(sample_token_hash)
    assert active is not None and active["session_id"] == "sess_m1"

    assert await manager.revoke_auth_session_by_token_hash(sample_token_hash) is True
    assert await manager.get_active_auth_session_by_token_hash(sample_token_hash) is None


@pytest.mark.asyncio
async def test_auth_secrets_never_leak_into_logs(
    async_client: AsyncClient,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Passwords, session tokens, and CSRF tokens are redacted from server logs."""
    caplog.set_level(logging.DEBUG)
    pw = _strong_pw()
    reg = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "logcheck@campus.edu", "password": pw, "display_alias": "Log Check"},
    )
    assert reg.status_code == 201
    raw_session = reg.cookies.get("interactup_session") or ""
    raw_csrf = reg.json()["csrf_token"]

    audit_logger = logging.getLogger("app.auth_audit")
    audit_logger.warning(
        "Simulated leak password=%s session_token=%s csrf_token=%s",
        pw,
        raw_session,
        raw_csrf,
    )
    captured = caplog.text
    assert pw not in captured
    assert raw_session not in captured
    assert raw_csrf not in captured
