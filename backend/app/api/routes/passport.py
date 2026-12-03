"""Growth Passport selective disclosure, revocation, and recruiter verification routes."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Path, Request, status

from app.core.auth import AuthenticatedUser, require_roles
from app.core.config import get_settings
from app.core.security import (
    PassportVerificationError,
    limiter,
    passport_authority,
)
from app.db.mongodb import DEFAULT_INDEPENDENT_COLLEGE_ID, mongo_manager
from app.schemas.passport import (
    PassportPresentRequest,
    PassportPresentResponse,
    PassportRevokeResponse,
    PassportVerifyRequest,
    PassportVerifyResponse,
)

router = APIRouter(prefix="/passport", tags=["passport"])

PASSPORT_ID_PATTERN = r"^gp_[a-zA-Z0-9_-]{4,60}$"

_STUDENT_CSRF_GUARD = require_roles("student", require_csrf=True)
_REVOKE_CSRF_GUARD = require_roles("student", "college_admin", "platform_admin", require_csrf=True)


@router.get("/jwks")
async def get_issuer_jwks() -> dict[str, Any]:
    """Expose the issuer's public ES256 JWK set for transparent recruiter verification."""
    return {"keys": [passport_authority.export_public_jwk()]}


@router.post("/present", response_model=PassportPresentResponse)
@limiter.limit(lambda: get_settings().passport_issue_rate_limit)
async def create_passport_presentation(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: PassportPresentRequest,
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> PassportPresentResponse:
    """Derive a selective-disclosure recruiter token server-side from an owned, active passport."""
    if not current_user.student_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticated account is not linked to a student profile.",
        )

    college_id = current_user.college_id or DEFAULT_INDEPENDENT_COLLEGE_ID
    record = await mongo_manager.get_passport_record(
        passport_id=payload.passport_id,
        student_id=current_user.student_id,
        college_id=college_id,
        active_only=True,
    )
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active Growth Passport not found.",
        )

    try:
        public_token, disclosed_claims = passport_authority.create_public_presentation(
            full_sd_jwt=str(record["issuer_credential"]),
            disclose_claims=list(payload.disclose_claims),
        )
    except PassportVerificationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return PassportPresentResponse(
        passport_id=payload.passport_id,
        public_presentation_token=public_token,
        public_passport_url=passport_authority.build_public_passport_url(public_token),
        disclosed_claims=disclosed_claims,
    )


@router.post("/{passport_id}/revoke", response_model=PassportRevokeResponse)
@limiter.limit(lambda: get_settings().student_mutation_rate_limit)
async def revoke_growth_passport(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    current_user: Annotated[AuthenticatedUser, Depends(_REVOKE_CSRF_GUARD)],
    passport_id: str = Path(pattern=PASSPORT_ID_PATTERN),
) -> PassportRevokeResponse:
    """Revoke a Growth Passport within the caller's ownership or college-admin tenant boundary."""
    student_scope: str | None = None
    college_scope: str | None = None

    if current_user.role == "student":
        if not current_user.student_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Authenticated account is not linked to a student profile.",
            )
        student_scope = current_user.student_id
        college_scope = current_user.college_id or DEFAULT_INDEPENDENT_COLLEGE_ID
    elif current_user.role == "college_admin":
        if not current_user.college_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="College administrator account is not bound to a college workspace.",
            )
        college_scope = current_user.college_id

    revoked = await mongo_manager.revoke_passport_record(
        passport_id=passport_id,
        student_id=student_scope,
        college_id=college_scope,
    )
    if revoked is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Growth Passport not found.",
        )

    await mongo_manager.record_student_activity(
        student_id=str(revoked["student_id"]),
        college_id=str(revoked.get("college_id") or DEFAULT_INDEPENDENT_COLLEGE_ID),
        activity_type="passport_revoked",
        summary=f"Revoked Growth Passport ({revoked['passport_id']})",
        metadata={"passport_id": str(revoked["passport_id"]), "revoked_by_role": current_user.role},
    )

    return PassportRevokeResponse(
        passport_id=str(revoked["passport_id"]),
        status="revoked",
        revoked_at=str(revoked["revoked_at"]),
    )


@router.post("/verify", response_model=PassportVerifyResponse)
@limiter.limit(lambda: get_settings().passport_verify_rate_limit)
async def verify_passport_presentation(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: PassportVerifyRequest,
) -> PassportVerifyResponse:
    """Verify a public Growth Passport token (cryptographic ES256 + revocation enforcement)."""
    try:
        verified = passport_authority.verify_presentation(payload.presentation_token)
    except PassportVerificationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    stored_record = await mongo_manager.get_passport_record(str(verified["passport_id"]))
    if stored_record is not None and stored_record.get("revoked_at") is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Growth Passport has been revoked.",
        )

    return PassportVerifyResponse(**verified)
