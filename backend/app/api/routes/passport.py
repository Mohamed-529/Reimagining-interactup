"""Growth Passport SD-JWT issuance, selective disclosure, and recruiter verification routes."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.core.config import get_settings
from app.core.security import (
    DEFAULT_RECRUITER_DISCLOSURE,
    PRIVATE_PROTECTED_CLAIMS,
    PassportVerificationError,
    limiter,
    passport_authority,
    set_passport_session_cookie,
)
from app.db.mongodb import mongo_manager
from app.schemas.passport import (
    PassportIssueRequest,
    PassportIssueResponse,
    PassportPresentRequest,
    PassportPresentResponse,
    PassportVerifyRequest,
    PassportVerifyResponse,
)

router = APIRouter(prefix="/passport", tags=["passport"])


@router.get("/jwks")
async def get_issuer_jwks() -> dict[str, Any]:
    """Expose the issuer's public ES256 JWK set for transparent recruiter verification."""
    return {"keys": [passport_authority.export_public_jwk()]}


@router.post("/issue", response_model=PassportIssueResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(lambda: get_settings().passport_issue_rate_limit)
async def issue_passport(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: PassportIssueRequest,
    response: Response,
) -> PassportIssueResponse:
    """Mint an SD-JWT Growth Passport, set an HttpOnly cookie, and return a recruiter token."""
    passport_id, full_sd_jwt = passport_authority.issue_growth_passport(payload)
    public_token, disclosed_claims = passport_authority.create_public_presentation(
        full_sd_jwt=full_sd_jwt,
        disclose_claims=DEFAULT_RECRUITER_DISCLOSURE,
    )
    public_url = passport_authority.build_public_passport_url(public_token)

    await mongo_manager.save_passport_record(
        passport_id=passport_id,
        student_id=payload.student_id,
        issuer_credential=full_sd_jwt,
        fluency_tier=payload.fluency_tier,
        streak_count=payload.streak_count,
        appreciation_points=payload.appreciation_points,
    )

    set_passport_session_cookie(response=response, passport_id=passport_id)

    return PassportIssueResponse(
        passport_id=passport_id,
        issuer=passport_authority.issuer,
        full_sd_jwt=full_sd_jwt,
        public_presentation_token=public_token,
        public_passport_url=public_url,
        disclosed_claims=disclosed_claims,
        hidden_claims=sorted(PRIVATE_PROTECTED_CLAIMS),
    )


@router.post("/present", response_model=PassportPresentResponse)
async def create_passport_presentation(
    payload: PassportPresentRequest,
) -> PassportPresentResponse:
    """Create a recruiter-safe selective-disclosure presentation from a student's SD-JWT."""
    try:
        public_token, disclosed_claims = passport_authority.create_public_presentation(
            full_sd_jwt=payload.full_sd_jwt,
            disclose_claims=list(payload.disclose_claims),
        )
    except PassportVerificationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    return PassportPresentResponse(
        public_presentation_token=public_token,
        public_passport_url=passport_authority.build_public_passport_url(public_token),
        disclosed_claims=disclosed_claims,
    )


@router.post("/verify", response_model=PassportVerifyResponse)
async def verify_passport_presentation(
    payload: PassportVerifyRequest,
) -> PassportVerifyResponse:
    """Verify a public Growth Passport presentation token and return only disclosed claims."""
    try:
        verified = passport_authority.verify_presentation(payload.presentation_token)
    except PassportVerificationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    return PassportVerifyResponse(**verified)
