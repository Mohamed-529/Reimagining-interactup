"""Multi-tenant college workspace management & college-admin routes (/api/v1/colleges/*)."""

from __future__ import annotations

import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status

from app.core.auth import AuthenticatedUser, require_roles
from app.core.config import get_settings
from app.core.security import limiter
from app.db.mongodb import CollegeAlreadyExistsError, mongo_manager
from app.schemas.college import (
    CollegeCreateRequest,
    CollegeListResponse,
    CollegePublicSummary,
    CollegeResponse,
    CollegeStudentListResponse,
)
from app.schemas.passport import StreakUpdateRequest, StudentPublicStateResponse

router = APIRouter(prefix="/colleges", tags=["colleges"])

STUDENT_ID_PATTERN = r"^[a-zA-Z0-9_-]{3,64}$"

_PLATFORM_ADMIN_CSRF_GUARD = require_roles("platform_admin", require_csrf=True)
_COLLEGE_ADMIN_READ_GUARD = require_roles("college_admin")
_COLLEGE_ADMIN_CSRF_GUARD = require_roles("college_admin", require_csrf=True)


def _require_admin_college_id(current_user: AuthenticatedUser) -> str:
    if not current_user.college_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="College administrator account is not bound to a college workspace.",
        )
    return current_user.college_id


@router.post(
    "",
    response_model=CollegeResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().student_mutation_rate_limit)
async def create_college_tenant(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: CollegeCreateRequest,
    _admin: Annotated[AuthenticatedUser, Depends(_PLATFORM_ADMIN_CSRF_GUARD)],
) -> CollegeResponse:
    """Create an isolated college tenant workspace (platform_admin only)."""
    college_id = f"col_{secrets.token_urlsafe(10)}"
    try:
        created = await mongo_manager.create_college(
            college_id=college_id,
            name=payload.name,
            slug=payload.slug,
            domain=payload.domain,
        )
    except CollegeAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A college workspace with this slug already exists.",
        ) from exc

    return CollegeResponse(
        college_id=str(created["college_id"]),
        name=str(created["name"]),
        slug=str(created["slug"]),
        domain=str(created["domain"]) if created.get("domain") is not None else None,
        status=created["status"],
        created_at=str(created["created_at"]),
    )


@router.get("", response_model=CollegeListResponse)
async def list_public_colleges(
    limit: int = Query(default=50, ge=1, le=200),
) -> CollegeListResponse:
    """List active college workspaces for student registration selection."""
    colleges = await mongo_manager.list_colleges(limit=limit)
    return CollegeListResponse(
        colleges=[
            CollegePublicSummary(
                college_id=str(col["college_id"]),
                name=str(col["name"]),
                slug=str(col["slug"]),
            )
            for col in colleges
        ]
    )


@router.get("/me/students", response_model=CollegeStudentListResponse)
async def list_my_college_students(
    current_user: Annotated[AuthenticatedUser, Depends(_COLLEGE_ADMIN_READ_GUARD)],
    limit: int = Query(default=50, ge=1, le=200),
) -> CollegeStudentListResponse:
    """List sanitized public student profiles belonging strictly to the admin's college."""
    college_id = _require_admin_college_id(current_user)
    students = await mongo_manager.list_students_by_college(college_id=college_id, limit=limit)
    return CollegeStudentListResponse(
        college_id=college_id,
        students=[StudentPublicStateResponse(**student) for student in students],
    )


@router.post(
    "/me/students/{student_id}/streak",
    response_model=StudentPublicStateResponse,
)
@limiter.limit(lambda: get_settings().student_mutation_rate_limit)
async def adjudicate_college_student_streak(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: StreakUpdateRequest,
    current_user: Annotated[AuthenticatedUser, Depends(_COLLEGE_ADMIN_CSRF_GUARD)],
    student_id: str = Path(pattern=STUDENT_ID_PATTERN),
) -> StudentPublicStateResponse:
    """Adjudicate a student's verified live match win/loss strictly inside the admin's college."""
    college_id = _require_admin_college_id(current_user)
    updated = await mongo_manager.record_streak_outcome(
        student_id=student_id,
        outcome=payload.outcome,
        college_id=college_id,
    )
    return StudentPublicStateResponse(**updated)
