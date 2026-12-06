"""Strict Pydantic v2 schemas for user authentication, sessions, and principal payloads."""

from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import Field, field_validator

from app.core.auth import Role
from app.schemas.passport import StrictBaseModel

_EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")
_COLLEGE_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$|^[a-z0-9]{2}$")
MIN_PASSWORD_LENGTH = 12


class AuthRegisterRequest(StrictBaseModel):
    """Strict self-registration payload for new student accounts (no role self-escalation)."""

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=MIN_PASSWORD_LENGTH, max_length=128)
    display_alias: str = Field(min_length=2, max_length=64)
    college_slug: Annotated[str, Field(min_length=2, max_length=48)] | None = None

    @field_validator("email")
    @classmethod
    def validate_and_normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not _EMAIL_RE.fullmatch(normalized):
            raise ValueError("A valid email address is required.")
        return normalized

    @field_validator("password")
    @classmethod
    def validate_password_non_blank(cls, value: str) -> str:
        if len(value.strip()) < MIN_PASSWORD_LENGTH:
            raise ValueError(
                f"Password must be at least {MIN_PASSWORD_LENGTH} non-whitespace characters."
            )
        return value

    @field_validator("display_alias")
    @classmethod
    def validate_display_alias(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Display alias must be at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("college_slug")
    @classmethod
    def validate_college_slug(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        if not _COLLEGE_SLUG_RE.fullmatch(normalized):
            raise ValueError(
                "College slug must be 2-48 lowercase alphanumeric characters or hyphens."
            )
        return normalized


class AuthLoginRequest(StrictBaseModel):
    """Strict email/password login payload."""

    email: str = Field(min_length=5, max_length=254)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not _EMAIL_RE.fullmatch(normalized):
            raise ValueError("A valid email address is required.")
        return normalized


class AuthUserResponse(StrictBaseModel):
    """Public authenticated principal representation (NEVER includes password_hash or demerits)."""

    user_id: str
    email: str
    display_alias: str
    role: Role
    college_id: str | None = None
    student_id: str | None = None
    created_at: str


class AuthSessionResponse(StrictBaseModel):
    """Response returned on successful registration or login alongside HttpOnly session cookie."""

    user: AuthUserResponse
    csrf_token: str
    expires_at: str


class AuthSessionBootstrapResponse(StrictBaseModel):
    """Non-error session bootstrap payload supporting same-origin and cross-origin reloads."""

    authenticated: bool
    user: AuthUserResponse | None = None
    csrf_token: str | None = None


class AuthLogoutResponse(StrictBaseModel):
    """Response confirming server-side session revocation and cookie clearing."""

    logged_out: Literal[True] = True
