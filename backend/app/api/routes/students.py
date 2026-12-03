"""Session-scoped & tenant-locked student journey routes (zero horizontal IDOR)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status

from app.core.auth import AuthenticatedUser, require_roles
from app.core.config import get_settings
from app.core.security import limiter, passport_authority
from app.db.mongodb import (
    CIRCLE_ID_TO_BADGE,
    DEFAULT_INDEPENDENT_COLLEGE_ID,
    StudentNotFoundError,
    mongo_manager,
)
from app.schemas.passport import (
    AchievementCatalogItemResponse,
    AchievementRecordResponse,
    CircleMembershipRequest,
    PassportIssueRequest,
    PublicPassportMintResponse,
    StudentAchievementsResponse,
    StudentActivitiesResponse,
    StudentActivityItemResponse,
    StudentPublicStateResponse,
)
from app.services.evidence_verifier import ACHIEVEMENT_CATALOG

router = APIRouter(prefix="/students", tags=["students"])

STUDENT_ID_PATTERN = r"^[a-zA-Z0-9_-]{3,64}$"

PUBLIC_STUDENT_DISCLOSURES: tuple[str, ...] = (
    "fluency_tier",
    "streak_count",
    "appreciation_points",
    "circle_badges",
)

_STUDENT_READ_GUARD = require_roles("student")
_STUDENT_CSRF_GUARD = require_roles("student", require_csrf=True)
_STUDENT_OR_ADMIN_READ_GUARD = require_roles("student", "college_admin", "platform_admin")


def _require_student_identity(current_user: AuthenticatedUser) -> tuple[str, str]:
    if not current_user.student_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticated account is not linked to a student profile.",
        )
    college_id = current_user.college_id or DEFAULT_INDEPENDENT_COLLEGE_ID
    return current_user.student_id, college_id


@router.get("/me/state", response_model=StudentPublicStateResponse)
async def get_my_student_state(
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_READ_GUARD)],
) -> StudentPublicStateResponse:
    """Return the authenticated student's persisted public state (zero private vault fields)."""
    student_id, college_id = _require_student_identity(current_user)
    public_state = await mongo_manager.get_student_public_state(
        student_id=student_id,
        college_id=college_id,
    )
    return StudentPublicStateResponse(**public_state)


@router.get("/me/achievements", response_model=StudentAchievementsResponse)
async def get_my_student_achievements(
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_READ_GUARD)],
) -> StudentAchievementsResponse:
    """Return verified earned achievements and transparent rule criteria for locked milestones."""
    student_id, college_id = _require_student_identity(current_user)
    earned_docs = await mongo_manager.list_student_achievements(
        student_id=student_id,
        college_id=college_id,
    )
    earned_by_code = {str(doc["rule_code"]): doc for doc in earned_docs}

    earned_records = [
        AchievementRecordResponse(
            achievement_id=str(doc["achievement_id"]),
            rule_code=str(doc["rule_code"]),
            title=str(doc["title"]),
            badge_label=str(doc["badge_label"]),
            status="verified",
            evidence_session_ids=[str(sid) for sid in doc.get("evidence_session_ids", [])],
            criteria_snapshot=dict(doc.get("criteria_snapshot", {})),
            earned_at=str(doc["earned_at"]),
        )
        for doc in earned_docs
    ]

    catalog_items = [
        AchievementCatalogItemResponse(
            rule_code=rule.rule_code,
            title=rule.title,
            badge_label=rule.badge_label,
            description=rule.description,
            criteria_summary=rule.criteria_summary,
            earned=rule.rule_code in earned_by_code,
            earned_at=(
                str(earned_by_code[rule.rule_code]["earned_at"])
                if rule.rule_code in earned_by_code
                else None
            ),
            evidence_session_ids=(
                [str(sid) for sid in earned_by_code[rule.rule_code].get("evidence_session_ids", [])]
                if rule.rule_code in earned_by_code
                else []
            ),
        )
        for rule in ACHIEVEMENT_CATALOG
    ]
    return StudentAchievementsResponse(earned=earned_records, catalog=catalog_items)


@router.get("/me/activities", response_model=StudentActivitiesResponse)
async def get_my_student_activities(
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_READ_GUARD)],
    limit: int = Query(default=30, ge=1, le=100),
) -> StudentActivitiesResponse:
    """Return newest-first immutable student activity timeline (zero private vault fields)."""
    student_id, college_id = _require_student_identity(current_user)
    activities = await mongo_manager.list_student_activities(
        student_id=student_id,
        limit=limit,
        college_id=college_id,
    )
    return StudentActivitiesResponse(
        activities=[
            StudentActivityItemResponse(
                activity_id=str(doc["activity_id"]),
                activity_type=str(doc["activity_type"]),
                summary=str(doc["summary"]),
                metadata=dict(doc.get("metadata", {})),
                created_at=str(doc["created_at"]),
            )
            for doc in activities
        ]
    )


@router.post("/me/circles", response_model=StudentPublicStateResponse)
@limiter.limit(lambda: get_settings().student_mutation_rate_limit)
async def update_my_circle_membership(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: CircleMembershipRequest,
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> StudentPublicStateResponse:
    """Persist joining or leaving an orbital circle strictly for the authenticated student."""
    student_id, college_id = _require_student_identity(current_user)
    updated = await mongo_manager.update_student_circle(
        student_id=student_id,
        circle_id=payload.circle_id,
        action=payload.action,
        college_id=college_id,
    )
    circle_label = CIRCLE_ID_TO_BADGE.get(payload.circle_id, payload.circle_id)
    await mongo_manager.record_student_activity(
        student_id=student_id,
        college_id=college_id,
        activity_type="circle_joined" if payload.action == "join" else "circle_left",
        summary=(
            f"Joined {circle_label} circle"
            if payload.action == "join"
            else f"Left {circle_label} circle"
        ),
        metadata={"circle_id": payload.circle_id, "action": payload.action},
    )
    return StudentPublicStateResponse(**updated)


@router.post("/me/streak/pause", response_model=StudentPublicStateResponse)
@limiter.limit(lambda: get_settings().student_mutation_rate_limit)
async def pause_my_streak(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> StudentPublicStateResponse:
    """Voluntarily pause the student's streak (Pause-on-Loss; zero self-reported win farming)."""
    student_id, college_id = _require_student_identity(current_user)
    updated = await mongo_manager.record_streak_outcome(
        student_id=student_id,
        outcome="loss",
        college_id=college_id,
    )
    await mongo_manager.record_student_activity(
        student_id=student_id,
        college_id=college_id,
        activity_type="streak_paused",
        summary=f"Activated Pause-on-Loss protection at {updated['streak_count']} days",
        metadata={"streak_count": int(updated["streak_count"]), "rank_tier": updated["rank_tier"]},
    )
    return StudentPublicStateResponse(**updated)


@router.post(
    "/me/passport/mint",
    response_model=PublicPassportMintResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().passport_issue_rate_limit)
async def mint_my_passport_from_vault(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> PublicPassportMintResponse:
    """Mint an ES256 SD-JWT Growth Passport strictly from the authenticated student's DB vault."""
    student_id, college_id = _require_student_identity(current_user)
    vault = await mongo_manager.get_student_vault(student_id=student_id, college_id=college_id)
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
        college_id=str(vault.get("college_id") or college_id),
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
        college_id=str(issue_req.college_id or college_id),
        issuer_credential=full_sd_jwt,
        public_presentation_token=public_token,
        fluency_tier=issue_req.fluency_tier,
        streak_count=issue_req.streak_count,
        appreciation_points=issue_req.appreciation_points,
        circle_badges=issue_req.circle_badges,
    )
    await mongo_manager.record_student_activity(
        student_id=student_id,
        college_id=college_id,
        activity_type="passport_minted",
        summary=f"Issued Growth Passport ({passport_id}) from verified student vault",
        metadata={
            "passport_id": passport_id,
            "fluency_tier": issue_req.fluency_tier,
            "streak_count": issue_req.streak_count,
        },
    )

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


@router.get("/{student_id}/state", response_model=StudentPublicStateResponse)
async def get_student_state_scoped(
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_OR_ADMIN_READ_GUARD)],
    student_id: str = Path(pattern=STUDENT_ID_PATTERN),
) -> StudentPublicStateResponse:
    """Read public student state for the owner, same-college admin, or platform admin."""
    if current_user.role == "student":
        if current_user.student_id != student_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Cannot inspect another student's profile.",
            )
        scoped_college = current_user.college_id or DEFAULT_INDEPENDENT_COLLEGE_ID
        public_state = await mongo_manager.get_student_public_state(
            student_id=student_id,
            college_id=scoped_college,
        )
        return StudentPublicStateResponse(**public_state)

    if current_user.role == "college_admin":
        if not current_user.college_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="College administrator account is not bound to a college workspace.",
            )
        public_state = await mongo_manager.get_student_public_state(
            student_id=student_id,
            college_id=current_user.college_id,
        )
        return StudentPublicStateResponse(**public_state)

    # platform_admin: permitted across college workspaces (still strictly sanitized public fields)
    public_state = await mongo_manager.get_student_public_state(student_id=student_id)
    return StudentPublicStateResponse(**public_state)
