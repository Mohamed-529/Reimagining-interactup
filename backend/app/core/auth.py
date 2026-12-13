"""Authentication core: Argon2id password hashing, server-side sessions, CSRF & RBAC guards."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal
from urllib.parse import urlsplit

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response, status

from app.core.config import Settings, get_settings
from app.db.mongodb import mongo_manager

Role = Literal["student", "college_admin", "recruiter", "partner", "platform_admin"]

# OWASP Argon2id configuration (memory=64 MiB, time=3, parallelism=4)
_ARGON2_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)

# Pre-computed dummy Argon2id hash used to equalize login timing on unknown emails
_DUMMY_ARGON2_HASH: str = _ARGON2_HASHER.hash("interactup-dummy-constant-time-sentinel")

CSRF_HEADER_NAME = "x-csrf-token"


@dataclass(frozen=True, slots=True)
class AuthenticatedUser:
    """Verified server-side principal derived strictly from an active session."""

    user_id: str
    email: str
    display_alias: str
    role: Role
    college_id: str | None
    student_id: str | None
    session_id: str
    token_hash: str
    csrf_token_hash: str
    created_at: str


def _resolve_request_settings(request: Request) -> Settings:
    return getattr(request.app.state, "settings", None) or get_settings()


def hash_password(plain_password: str) -> str:
    """Hash a user password using Argon2id with unique random salt."""
    return _ARGON2_HASHER.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    try:
        return bool(_ARGON2_HASHER.verify(password_hash, plain_password))
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def verify_dummy_password(plain_password: str) -> None:
    """Perform a dummy Argon2id verification to mitigate user-enumeration timing attacks."""
    try:
        _ARGON2_HASHER.verify(_DUMMY_ARGON2_HASH, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return


def password_needs_rehash(password_hash: str) -> bool:
    """Return True if stored Argon2id hash parameters should be upgraded."""
    try:
        return bool(_ARGON2_HASHER.check_needs_rehash(password_hash))
    except InvalidHashError:
        return True


def generate_opaque_token() -> str:
    """Generate a 256-bit cryptographically random URL-safe opaque token."""
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str, settings: Settings) -> str:
    """Derive a keyed HMAC-SHA256 digest of an opaque session or CSRF token."""
    secret_bytes = settings.session_secret.get_secret_value().encode("utf-8")
    return hmac.new(secret_bytes, raw_token.encode("utf-8"), hashlib.sha256).hexdigest()


def set_auth_cookies(
    response: Response,
    *,
    raw_session_token: str,
    raw_csrf_token: str,
    settings: Settings,
) -> None:
    """Attach hardened HttpOnly session cookie and paired double-submit CSRF cookie."""
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_session_token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=raw_csrf_token,
        max_age=settings.session_ttl_seconds,
        httponly=False,
        secure=settings.effective_cookie_secure,
        samesite=settings.cookie_samesite,
        path="/",
    )


def clear_auth_cookies(response: Response, settings: Settings) -> None:
    """Clear both session and CSRF cookies cleanly on logout."""
    for cookie_key in (settings.session_cookie_name, settings.csrf_cookie_name):
        response.delete_cookie(
            key=cookie_key,
            path="/",
            secure=settings.effective_cookie_secure,
            samesite=settings.cookie_samesite,
        )


async def create_and_attach_session(
    *,
    response: Response,
    user_doc: dict[str, object],
    settings: Settings,
) -> tuple[str, str]:
    """Create a hashed server-side session, set auth cookies, and return (csrf_token, expires)."""
    raw_session_token = generate_opaque_token()
    raw_csrf_token = generate_opaque_token()
    token_hash = hash_session_token(raw_session_token, settings)
    csrf_token_hash = hash_session_token(raw_csrf_token, settings)

    session_id = f"sess_{secrets.token_urlsafe(12)}"
    expires_at = datetime.now(UTC) + timedelta(seconds=settings.session_ttl_seconds)

    college_raw = user_doc.get("college_id")
    student_raw = user_doc.get("student_id")
    await mongo_manager.create_auth_session(
        session_id=session_id,
        token_hash=token_hash,
        csrf_token_hash=csrf_token_hash,
        user_id=str(user_doc["user_id"]),
        role=str(user_doc["role"]),
        college_id=str(college_raw) if college_raw is not None else None,
        student_id=str(student_raw) if student_raw is not None else None,
        expires_at=expires_at,
    )
    set_auth_cookies(
        response,
        raw_session_token=raw_session_token,
        raw_csrf_token=raw_csrf_token,
        settings=settings,
    )
    return raw_csrf_token, expires_at.isoformat()


def _extract_origin_from_url(url_value: str) -> str | None:
    try:
        parsed = urlsplit(url_value.strip())
    except ValueError:
        return None
    if not parsed.scheme or not parsed.netloc:
        return None
    return f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"


async def get_current_user(request: Request) -> AuthenticatedUser:
    """Authenticate an incoming request strictly via its server-side hashed session cookie."""
    settings = _resolve_request_settings(request)
    raw_session_token = request.cookies.get(settings.session_cookie_name)
    if not raw_session_token or len(raw_session_token) < 20:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    token_hash = hash_session_token(raw_session_token, settings)
    session_doc = await mongo_manager.get_active_auth_session_by_token_hash(token_hash)
    if session_doc is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session is invalid, expired, or revoked.",
        )

    user_doc = await mongo_manager.get_user_by_id(str(session_doc["user_id"]))
    if user_doc is None or user_doc.get("status") != "active":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is unavailable or inactive.",
        )

    role_val = str(user_doc["role"])
    if role_val not in {"student", "college_admin", "recruiter", "partner", "platform_admin"}:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid account role.",
        )

    college_raw = user_doc.get("college_id")
    student_raw = user_doc.get("student_id")
    return AuthenticatedUser(
        user_id=str(user_doc["user_id"]),
        email=str(user_doc["email"]),
        display_alias=str(user_doc["display_alias"]),
        role=role_val,  # type: ignore[arg-type]
        college_id=str(college_raw) if college_raw is not None else None,
        student_id=str(student_raw) if student_raw is not None else None,
        session_id=str(session_doc["session_id"]),
        token_hash=token_hash,
        csrf_token_hash=str(session_doc["csrf_token_hash"]),
        created_at=str(user_doc.get("created_at", "")),
    )


async def verify_csrf(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),  # noqa: B008
) -> AuthenticatedUser:
    """Enforce Origin/Referer allowlist + session-bound double-submit CSRF token on mutations."""
    settings = _resolve_request_settings(request)
    allowed_origins = {origin.rstrip("/").lower() for origin in settings.cors_origin_list}

    origin_header = request.headers.get("origin")
    referer_header = request.headers.get("referer")

    if origin_header is not None:
        normalized_origin = _extract_origin_from_url(origin_header)
        if normalized_origin is None or normalized_origin not in allowed_origins:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Untrusted request origin.",
            )
    elif referer_header is not None:
        normalized_referer = _extract_origin_from_url(referer_header)
        if normalized_referer is None or normalized_referer not in allowed_origins:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Untrusted request referer.",
            )
    elif settings.cookie_samesite == "none" or settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Origin header is required for cross-site authenticated mutations.",
        )

    header_token = request.headers.get(CSRF_HEADER_NAME)
    cookie_token = request.cookies.get(settings.csrf_cookie_name)
    if not header_token or not cookie_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing CSRF token.",
        )

    if not secrets.compare_digest(header_token, cookie_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid CSRF token.",
        )

    expected_hash = hash_session_token(header_token, settings)
    if not secrets.compare_digest(expected_hash, current_user.csrf_token_hash):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF token does not match active session.",
        )

    return current_user


def require_roles(
    *allowed_roles: Role,
    require_csrf: bool = False,
) -> Callable[..., Awaitable[AuthenticatedUser]]:
    """Build a FastAPI dependency restricting a route to the specified authenticated roles."""
    allowed_set = frozenset(allowed_roles)
    auth_dep = verify_csrf if require_csrf else get_current_user

    async def _role_guard(
        current_user: AuthenticatedUser = Depends(auth_dep),  # noqa: B008
    ) -> AuthenticatedUser:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions for this action.",
            )
        return current_user

    return _role_guard
