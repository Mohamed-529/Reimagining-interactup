"""Persistent student journey routes: circles, Pause-on-Loss streak, and zero-leak passport mint."""

from __future__ import annotations

from fastapi import APIRouter, Path, Request, Response, status

from app.core.config import get_settings
from app.core.security import (
    limiter,
    passport_authority,
    set_passport_session_cookie,
)
from app.db.mongodb import CIRCLE_ID_TO_BADGE, StudentNotFoundError, mongo_manager
from app.schemas.passport import (
    CircleMembershipRequest,
    PassportIssueRequest,
    PublicPassportMintResponse,
    StreakUpdateRequest,
    StudentPublicStateResponse,
)

router = APIRouter(prefix="/students", tags=["students"])

STUDENT_ID_PATTERN = r"^[a-zA-Z0-9_-]{3,64}$"

PUBLIC_STUDENT_DISCLOSURES: tuple[str, ...] = (
    "fluency_tier",
    "streak_count",
    "appreciation_points",
    "circle_badges",
)


@router.get("/{student_id}/state", response_model=StudentPublicStateResponse)
async def get_student_state(
    student_id: str = Path(pattern=STUDENT_ID_PATTERN),
) -> StudentPublicStateResponse:
    """Return persisted public student state (circles, streak, rank) with zero private fields."""
    public_state = await mongo_manager.get_student_public_state(student_id=student_id)
    return StudentPublicStateResponse(**public_state)


@router.post("/{student_id}/circles", response_model=StudentPublicStateResponse)
async def update_student_circle_membership(
    payload: CircleMembershipRequest,
    student_id: str = Path(pattern=STUDENT_ID_PATTERN),
) -> StudentPublicStateResponse:
    """Persist joining or leaving an orbital circle in MongoDB/store."""
    updated = await mongo_manager.update_student_circle(
        student_id=student_id,
        circle_id=payload.circle_id,
        action=payload.action,
    )
    return StudentPublicStateResponse(**updated)


@router.post("/{student_id}/streak", response_model=StudentPublicStateResponse)
async def record_student_streak_outcome(
    payload: StreakUpdateRequest,
    student_id: str = Path(pattern=STUDENT_ID_PATTERN),
) -> StudentPublicStateResponse:
    """Persist a Pause-on-Loss streak win or loss without resetting rank on loss."""
    updated = await mongo_manager.record_streak_outcome(
        student_id=student_id,
        outcome=payload.outcome,
    )
    return StudentPublicStateResponse(**updated)


@router.post(
    "/{student_id}/passport/mint",
    response_model=PublicPassportMintResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().passport_issue_rate_limit)
async def mint_student_passport_from_vault(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    response: Response,
    student_id: str = Path(pattern=STUDENT_ID_PATTERN),
) -> PublicPassportMintResponse:
    """Mint an ES256 SD-JWT Growth Passport directly from the persisted MongoDB student vault.

    Private demerits and PII are read strictly server-side, hashed into salted SHA-256 _sd
    digests, and NEVER transmitted back in the browser response.
    """
    vault = await mongo_manager.get_student_vault(student_id=student_id)
    if vault is None:
        raise StudentNotFoundError(student_id)
    earned_badges = [str(b) for b in vault.get("earned_badges", [])]
    joined_circle_badges = [
        CIRCLE_ID_TO_BADGE.get(cid, cid) for cid in vault.get("joined_circles", [])
    ]
    circle_badges = list(dict.fromkeys([*earned_badges, *joined_circle_badges]))[:12]

    raw_private_email = vault.get("private_email")
    issue_req = PassportIssueRequest(
        student_id=str(vault["student_id"]),
        display_alias=str(vault["display_alias"]),
        fluency_tier=vault["fluency_tier"],
        streak_count=int(vault["streak_count"]),
        appreciation_points=int(vault["appreciation_points"]),
        circle_badges=circle_badges,
        private_demerit_points=int(vault["private_demerit_points"]),
        private_demerit_notes=list(vault["private_demerit_notes"]),
        private_email=str(raw_private_email) if raw_private_email is not None else None,
    )

    passport_id, full_sd_jwt = passport_authority.issue_growth_passport(issue_req)
    public_token, disclosed_claims = passport_authority.create_public_presentation(
        full_sd_jwt=full_sd_jwt,
        disclose_claims=PUBLIC_STUDENT_DISCLOSURES,
    )
    verified = passport_authority.verify_presentation(public_token)
    public_url = passport_authority.build_public_passport_url(public_token)

    await mongo_manager.save_passport_record(
        passport_id=passport_id,
        student_id=issue_req.student_id,
        issuer_credential=full_sd_jwt,
        public_presentation_token=public_token,
        fluency_tier=issue_req.fluency_tier,
        streak_count=issue_req.streak_count,
        appreciation_points=issue_req.appreciation_points,
        circle_badges=issue_req.circle_badges,
    )
    set_passport_session_cookie(response=response, passport_id=passport_id)

    return PublicPassportMintResponse(
        passport_id=passport_id,
        issuer=passport_authority.issuer,
        public_presentation_token=public_token,
        public_passport_url=public_url,
        disclosed_claims=disclosed_claims,
        redacted_digest_count=int(verified["hidden_digest_count"]),
        fluency_tier=issue_req.fluency_tier,
        streak_count=issue_req.streak_count,
        appreciation_points=issue_req.appreciation_points,
        circle_badges=issue_req.circle_badges,
    )
