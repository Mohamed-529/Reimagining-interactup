"""Strict Pydantic v2 schemas for multi-tenant college workspaces and admin endpoints."""

from __future__ import annotations

import re
from typing import Annotated, Literal

from pydantic import Field, field_validator

from app.schemas.passport import StrictBaseModel, StudentPublicStateResponse

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$|^[a-z0-9]{2}$")
_DOMAIN_RE = re.compile(r"^[a-z0-9.-]+\.[a-z]{2,}$")


class CollegeCreateRequest(StrictBaseModel):
    """Platform-admin payload for creating an isolated college tenant."""

    name: str = Field(min_length=2, max_length=120)
    slug: str = Field(min_length=2, max_length=48)
    domain: Annotated[str, Field(min_length=4, max_length=120)] | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("College name must be at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str) -> str:
        normalized = value.strip().lower()
        if not _SLUG_RE.fullmatch(normalized):
            raise ValueError(
                "College slug must be 2-48 lowercase alphanumeric characters or hyphens."
            )
        return normalized

    @field_validator("domain")
    @classmethod
    def validate_domain(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.strip().lower()
        if not _DOMAIN_RE.fullmatch(normalized):
            raise ValueError("College domain must be a valid hostname (e.g. campus.edu).")
        return normalized


class CollegeResponse(StrictBaseModel):
    """Full college metadata returned to platform admins upon tenant creation."""

    college_id: str
    name: str
    slug: str
    domain: str | None = None
    status: Literal["active", "suspended"]
    created_at: str


class CollegePublicSummary(StrictBaseModel):
    """Minimal public college summary for student registration tenant selection."""

    college_id: str
    name: str
    slug: str


class CollegeListResponse(StrictBaseModel):
    """Public list of active colleges available for enrollment."""

    colleges: list[CollegePublicSummary]


class CollegeStudentListResponse(StrictBaseModel):
    """Tenant-scoped list of sanitized student public profiles for a college admin."""

    college_id: str
    students: list[StudentPublicStateResponse]
