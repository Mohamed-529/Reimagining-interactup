"""Shared authentication, CSRF, and multi-role test helpers for Phase 1 security suites."""

from __future__ import annotations

import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from httpx import ASGITransport, AsyncClient

from app.core.auth import Role, hash_password, hash_session_token
from app.core.config import get_settings
from app.db.mongodb import DEFAULT_INDEPENDENT_COLLEGE_ID, mongo_manager
from app.main import app

TRUSTED_TEST_ORIGIN = "http://localhost:5173"


def strong_password() -> str:
    """Generate a high-entropy 12+ character password dynamically (zero hardcoded literals)."""
    return f"Nexus!Pass-{secrets.token_hex(8)}"


def csrf_headers(csrf_token: str) -> dict[str, str]:
    """Return trusted Origin + X-CSRF-Token headers for authenticated mutations."""
    return {
        "Origin": TRUSTED_TEST_ORIGIN,
        "X-CSRF-Token": csrf_token,
    }


def make_https_client() -> AsyncClient:
    """Create a fresh isolated AsyncClient with its own cookie jar over HTTPS."""
    return AsyncClient(
        transport=ASGITransport(app=app),
        base_url="https://testserver",
    )


async def register_student_session(
    client: AsyncClient,
    *,
    email: str,
    display_alias: str,
    college_slug: str | None = None,
) -> dict[str, Any]:
    """Register a student via HTTP and return user metadata + CSRF headers."""
    payload: dict[str, Any] = {
        "email": email,
        "password": strong_password(),
        "display_alias": display_alias,
    }
    if college_slug is not None:
        payload["college_slug"] = college_slug

    resp = await client.post("/api/v1/auth/register", json=payload)
    assert resp.status_code == 201, (
        f"Expected 201 from /auth/register, got {resp.status_code}: {resp.text}"
    )
    body = resp.json()
    return {
        "user": body["user"],
        "student_id": str(body["user"]["student_id"]),
        "college_id": str(body["user"]["college_id"]),
        "csrf_token": str(body["csrf_token"]),
        "headers": csrf_headers(str(body["csrf_token"])),
    }


async def seed_role_session(
    client: AsyncClient,
    *,
    role: Role,
    email: str,
    display_alias: str,
    college_id: str | None = None,
    create_student_profile: bool = False,
    private_demerit_points: int = 0,
    private_demerit_notes: list[str] | None = None,
) -> dict[str, Any]:
    """Seed an authenticated user of any role with a valid server-side hashed session."""
    user_id = f"usr_{secrets.token_urlsafe(10)}"
    student_id: str | None = None
    resolved_college_id = college_id

    if role == "student" or create_student_profile:
        student_id = f"stu_{secrets.token_urlsafe(10)}"
        resolved_college_id = college_id or DEFAULT_INDEPENDENT_COLLEGE_ID

    user_doc = await mongo_manager.create_user(
        user_id=user_id,
        email=email,
        display_alias=display_alias,
        password_hash=hash_password(strong_password()),
        role=role,
        college_id=resolved_college_id,
        student_id=student_id,
    )
    if student_id is not None:
        await mongo_manager.create_student_profile(
            student_id=student_id,
            display_alias=display_alias,
            private_email=email,
            college_id=resolved_college_id or DEFAULT_INDEPENDENT_COLLEGE_ID,
            private_demerit_points=private_demerit_points,
            private_demerit_notes=private_demerit_notes,
        )

    raw_session = secrets.token_urlsafe(32)
    raw_csrf = secrets.token_urlsafe(32)
    settings = get_settings()
    await mongo_manager.create_auth_session(
        session_id=f"sess_{secrets.token_urlsafe(10)}",
        token_hash=hash_session_token(raw_session, settings),
        csrf_token_hash=hash_session_token(raw_csrf, settings),
        user_id=user_id,
        role=role,
        college_id=resolved_college_id,
        student_id=student_id,
        expires_at=datetime.now(UTC) + timedelta(hours=2),
    )

    client.cookies.set(settings.session_cookie_name, raw_session)
    client.cookies.set(settings.csrf_cookie_name, raw_csrf)

    return {
        "user": user_doc,
        "user_id": user_id,
        "student_id": student_id,
        "college_id": resolved_college_id,
        "csrf_token": raw_csrf,
        "headers": csrf_headers(raw_csrf),
    }
