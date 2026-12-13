"""Authenticated Phase 2 AI Speaker Booth: audio upload + STT, SSE coaching, history & badges."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from typing import Annotated, Any

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    Query,
    Request,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse

from app.core.auth import AuthenticatedUser, require_roles
from app.core.config import Settings, get_settings
from app.core.security import limiter, passport_authority
from app.db.mongodb import (
    CIRCLE_ID_TO_BADGE,
    DEFAULT_INDEPENDENT_COLLEGE_ID,
    StudentNotFoundError,
    mongo_manager,
)
from app.schemas.passport import (
    EvidenceCheckResponse,
    FluencyTier,
    PassportIssueRequest,
    PublicPassportMintResponse,
    SpeakerBadgeMintRequest,
    SpeakerBoothAnalyzeRequest,
    SpeakerBoothAnalyzeResponse,
    SpeakerBoothStreamEvent,
    SpeakerBoothStreamRequest,
    SpeakerSessionDetailResponse,
    SpeakerSessionListResponse,
)
from app.services.evidence_verifier import (
    enforce_trusted_audio_evidence,
    evaluate_newly_eligible_achievements,
    evaluate_session_evidence,
)
from app.services.speech_analysis import analyze_speech
from app.services.transcription import (
    AudioValidationError,
    TranscriptionUnavailableError,
    transcription_service,
    validate_audio_upload,
)

router = APIRouter(prefix="/speaker-booth", tags=["speaker-booth"])

SESSION_ID_PATTERN = r"^ses_[a-zA-Z0-9_-]{4,60}$"

_STUDENT_READ_GUARD = require_roles("student")
_STUDENT_CSRF_GUARD = require_roles("student", require_csrf=True)
_SESSION_DETAIL_READ_GUARD = require_roles("student", "college_admin", "platform_admin")

SPEAKER_BADGE_PUBLIC_CLAIMS: tuple[str, ...] = (
    "fluency_tier",
    "streak_count",
    "appreciation_points",
    "circle_badges",
)


def _resolve_settings(request: Request) -> Settings:
    return getattr(request.app.state, "settings", None) or get_settings()


def _require_student_identity(current_user: AuthenticatedUser) -> tuple[str, str]:
    if not current_user.student_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authenticated account is not linked to a student profile.",
        )
    college_id = current_user.college_id or DEFAULT_INDEPENDENT_COLLEGE_ID
    return current_user.student_id, college_id


def _split_progressive_segments(transcript: str) -> list[str]:
    """Split a pitch into 3 progressive cumulative windows for SSE streaming."""
    words = transcript.split()
    if len(words) < 9:
        return [transcript.strip()]

    step_one = max(3, len(words) // 3)
    step_two = max(step_one + 2, (2 * len(words)) // 3)
    return [
        " ".join(words[:step_one]),
        " ".join(words[:step_two]),
        " ".join(words),
    ]


def _format_sse_frame(event: SpeakerBoothStreamEvent) -> str:
    return f"event: {event.event_type}\ndata: {event.model_dump_json()}\n\n"


def _to_session_detail_response(
    doc: dict[str, Any],
    *,
    newly_earned: list[str] | None = None,
) -> SpeakerSessionDetailResponse:
    raw_checks = doc.get("evidence_checks", [])
    checks = [EvidenceCheckResponse(**check) for check in raw_checks if isinstance(check, dict)]
    evidence_status = (
        "verified" if doc.get("evidence_status", "verified") == "verified" else "needs_practice"
    )
    return SpeakerSessionDetailResponse(
        session_id=str(doc["session_id"]),
        student_id=str(doc["student_id"]),
        college_id=str(doc.get("college_id") or DEFAULT_INDEPENDENT_COLLEGE_ID),
        topic=str(doc["topic"]),
        input_mode=str(doc.get("input_mode", "transcript_practice")),
        transcript=str(doc.get("transcript", "")),
        duration_seconds=float(doc.get("duration_seconds", 0.0)),
        word_count=int(doc.get("word_count", 0)),
        wpm=float(doc["wpm"]),
        filler_words=[str(w) for w in doc.get("filler_words", [])],
        filler_count=int(doc["filler_count"]),
        clarity_score=int(doc["clarity_score"]),
        pacing_score=int(doc.get("pacing_score", 0)),
        structure_score=int(doc.get("structure_score", 0)),
        vocabulary_diversity=float(doc.get("vocabulary_diversity", 0.0)),
        confidence_score=int(doc["confidence_score"]),
        confidence_tier=doc["confidence_tier"],
        actionable_coach_tip=str(doc.get("actionable_coach_tip", "")),
        feedback_strengths=[str(s) for s in doc.get("feedback_strengths", [])],
        feedback_improvements=[str(s) for s in doc.get("feedback_improvements", [])],
        evidence_status=evidence_status,
        evidence_checks=checks,
        qualifies_for_passport=bool(doc.get("qualifies_for_passport", True)),
        stt_provider=str(doc.get("stt_provider", "guided_transcript")),
        audio_sha256=str(doc["audio_sha256"]) if doc.get("audio_sha256") is not None else None,
        audio_mime_type=(
            str(doc["audio_mime_type"]) if doc.get("audio_mime_type") is not None else None
        ),
        audio_bytes=int(doc["audio_bytes"]) if doc.get("audio_bytes") is not None else None,
        latency_ms=float(doc["latency_ms"]),
        newly_earned_achievements=list(newly_earned or []),
        created_at=str(doc["created_at"]),
    )


async def _persist_verified_session_and_achievements(
    *,
    student_id: str,
    college_id: str,
    topic: str,
    transcript: str,
    duration_seconds: float,
    input_mode: str,
    stt_provider: str,
    latency_ms: float,
    audio_sha256: str | None = None,
    audio_mime_type: str | None = None,
    audio_bytes: int | None = None,
    environment: str,
) -> tuple[dict[str, Any], list[str]]:
    """Run deterministic speech + evidence checks, persist session, activity & achievements."""
    analysis = analyze_speech(transcript=transcript, elapsed_seconds=duration_seconds)
    evaluation = enforce_trusted_audio_evidence(
        evaluate_session_evidence(analysis=analysis, duration_seconds=duration_seconds),
        environment=environment,
        input_mode=input_mode,
        stt_provider=stt_provider,
        audio_sha256=audio_sha256,
    )

    saved_session = await mongo_manager.record_speaker_session(
        student_id=student_id,
        college_id=college_id,
        topic=topic,
        wpm=analysis.wpm,
        filler_count=analysis.filler_count,
        clarity_score=analysis.clarity_score,
        confidence_score=analysis.confidence_score,
        confidence_tier=analysis.confidence_tier,
        latency_ms=latency_ms,
        advance_streak=evaluation.qualifies_for_passport,
        input_mode=input_mode,
        transcript=transcript,
        duration_seconds=duration_seconds,
        word_count=analysis.word_count,
        filler_words=analysis.filler_words,
        pacing_score=analysis.pacing_score,
        structure_score=analysis.structure_score,
        vocabulary_diversity=analysis.vocabulary_diversity,
        actionable_coach_tip=analysis.actionable_coach_tip,
        feedback_strengths=analysis.feedback_strengths,
        feedback_improvements=analysis.feedback_improvements,
        evidence_status=evaluation.evidence_status,
        evidence_checks=[check.to_dict() for check in evaluation.checks],
        qualifies_for_passport=evaluation.qualifies_for_passport,
        stt_provider=stt_provider,
        audio_sha256=audio_sha256,
        audio_mime_type=audio_mime_type,
        audio_bytes=audio_bytes,
    )

    await mongo_manager.record_student_activity(
        student_id=student_id,
        college_id=college_id,
        activity_type="speaking_session_completed",
        summary=(
            f"Completed {analysis.confidence_tier} speaking run on '{topic[:64]}' "
            f"({evaluation.evidence_status})"
        ),
        metadata={
            "session_id": str(saved_session["session_id"]),
            "input_mode": input_mode,
            "evidence_status": evaluation.evidence_status,
            "clarity_score": analysis.clarity_score,
            "structure_score": analysis.structure_score,
            "wpm": analysis.wpm,
        },
    )

    newly_earned_titles: list[str] = []
    if evaluation.qualifies_for_passport:
        verified_sessions = await mongo_manager.list_speaker_sessions(
            student_id=student_id,
            limit=100,
            college_id=college_id,
            evidence_status="verified",
        )
        verified_ids = [str(s["session_id"]) for s in verified_sessions]
        existing_achievements = await mongo_manager.list_student_achievements(
            student_id=student_id,
            college_id=college_id,
        )
        existing_codes = {str(item["rule_code"]) for item in existing_achievements}

        unlocked_specs = evaluate_newly_eligible_achievements(
            session_doc=saved_session,
            verified_session_ids=verified_ids,
            existing_rule_codes=existing_codes,
        )
        for rule_def, evidence_ids, snapshot in unlocked_specs:
            granted = await mongo_manager.grant_student_achievement(
                student_id=student_id,
                college_id=college_id,
                rule_code=rule_def.rule_code,
                title=rule_def.title,
                badge_label=rule_def.badge_label,
                evidence_session_ids=evidence_ids,
                criteria_snapshot=snapshot,
            )
            if granted is not None:
                newly_earned_titles.append(rule_def.badge_label)
                await mongo_manager.record_student_activity(
                    student_id=student_id,
                    college_id=college_id,
                    activity_type="achievement_earned",
                    summary=f"Earned verified achievement: {rule_def.badge_label}",
                    metadata={
                        "rule_code": rule_def.rule_code,
                        "achievement_id": str(granted["achievement_id"]),
                        "evidence_session_ids": evidence_ids,
                    },
                )

    return saved_session, newly_earned_titles


@router.post("/analyze", response_model=SpeakerBoothAnalyzeResponse)
@limiter.limit(lambda: get_settings().speaker_booth_rate_limit)
async def analyze_speech_chunk(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: SpeakerBoothAnalyzeRequest,
    _current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> SpeakerBoothAnalyzeResponse:
    """Analyze a single transcript chunk for WPM pace, filler words, and confidence score."""
    analysis = analyze_speech(
        transcript=payload.transcript_chunk,
        elapsed_seconds=payload.elapsed_seconds,
    )

    return SpeakerBoothAnalyzeResponse(
        words_per_minute=analysis.wpm,
        filler_word_count=analysis.filler_count,
        detected_fillers=analysis.filler_words,
        confidence_score=analysis.confidence_score,
        suggested_fluency_tier=analysis.confidence_tier,
    )


@router.post(
    "/sessions/audio",
    response_model=SpeakerSessionDetailResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().speaker_booth_rate_limit)
async def upload_and_analyze_audio_session(
    request: Request,
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
    audio: UploadFile = File(...),  # noqa: B008
    topic: str = Form(..., min_length=3, max_length=240),  # noqa: B008
    duration_seconds: float = Form(..., gt=0.5, le=120.0),  # noqa: B008
    fallback_transcript: str | None = Form(default=None, max_length=5000),  # noqa: B008
) -> SpeakerSessionDetailResponse:
    """Ingest real recorded audio, verify headers/SHA-256, transcribe via STT & persist evidence."""
    student_id, college_id = _require_student_identity(current_user)
    cleaned_topic = topic.strip()
    if len(cleaned_topic) < 3:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Topic must be at least 3 non-whitespace characters.",
        )
    vault = await mongo_manager.get_student_vault(student_id=student_id, college_id=college_id)
    if vault is None:
        raise StudentNotFoundError(student_id)

    settings = _resolve_settings(request)
    started = time.perf_counter()

    # Enforce hard upper bound while reading uploaded audio to prevent memory exhaustion
    raw_bytes = await audio.read(settings.max_audio_upload_bytes + 1)
    try:
        artifact = validate_audio_upload(
            raw_bytes=raw_bytes,
            content_type=audio.content_type,
            filename=audio.filename,
            max_bytes=settings.max_audio_upload_bytes,
        )
        transcription = await transcription_service.transcribe_audio(
            artifact=artifact,
            settings=settings,
            fallback_transcript=fallback_transcript,
        )
    except AudioValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
    except TranscriptionUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc

    latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
    saved_session, newly_earned = await _persist_verified_session_and_achievements(
        student_id=student_id,
        college_id=college_id,
        topic=cleaned_topic,
        transcript=transcription.transcript,
        duration_seconds=duration_seconds,
        input_mode="audio_upload",
        stt_provider=transcription.stt_provider,
        latency_ms=latency_ms,
        audio_sha256=transcription.audio_sha256,
        audio_mime_type=transcription.audio_mime_type,
        audio_bytes=transcription.audio_bytes,
        environment=settings.environment,
    )
    return _to_session_detail_response(saved_session, newly_earned=newly_earned)


@router.get("/sessions", response_model=SpeakerSessionListResponse)
async def list_my_speaking_sessions(
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_READ_GUARD)],
    limit: int = Query(default=20, ge=1, le=100),
) -> SpeakerSessionListResponse:
    """Return the authenticated student's newest-first saved speaking session history."""
    student_id, college_id = _require_student_identity(current_user)
    sessions = await mongo_manager.list_speaker_sessions(
        student_id=student_id,
        limit=limit,
        college_id=college_id,
    )
    return SpeakerSessionListResponse(
        sessions=[_to_session_detail_response(doc) for doc in sessions]
    )


@router.get("/sessions/{session_id}", response_model=SpeakerSessionDetailResponse)
async def get_speaking_session_detail(
    current_user: Annotated[AuthenticatedUser, Depends(_SESSION_DETAIL_READ_GUARD)],
    session_id: str = Path(pattern=SESSION_ID_PATTERN),
) -> SpeakerSessionDetailResponse:
    """Inspect a saved speaking session strictly within ownership or college-admin tenant scope."""
    student_scope: str | None = None
    college_scope: str | None = None

    if current_user.role == "student":
        student_scope, college_scope = _require_student_identity(current_user)
    elif current_user.role == "college_admin":
        if not current_user.college_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="College administrator account is not bound to a college workspace.",
            )
        college_scope = current_user.college_id

    found = await mongo_manager.get_speaker_session_by_id(
        session_id=session_id,
        student_id=student_scope,
        college_id=college_scope,
    )
    if found is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Speaking session not found.",
        )
    return _to_session_detail_response(found)


@router.post("/analyze-stream")
@limiter.limit(lambda: get_settings().speaker_booth_rate_limit)
async def analyze_speech_stream(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: SpeakerBoothStreamRequest,
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> StreamingResponse:
    """Stream progressive AI Speaker Booth diagnostics via SSE and persist verified evidence."""
    student_id, college_id = _require_student_identity(current_user)
    vault = await mongo_manager.get_student_vault(student_id=student_id, college_id=college_id)
    if vault is None:
        raise StudentNotFoundError(student_id)

    started = time.perf_counter()
    segments = _split_progressive_segments(payload.transcript)
    total_chunks = len(segments)

    async def event_generator() -> AsyncIterator[str]:
        for idx, cumulative_text in enumerate(segments, start=1):
            fraction = idx / total_chunks
            elapsed_slice = max(0.5, payload.duration_seconds * fraction)
            analysis = analyze_speech(
                transcript=cumulative_text,
                elapsed_seconds=elapsed_slice,
            )
            latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
            is_final = idx == total_chunks
            event_type = "final_summary" if is_final else "chunk_metrics"

            persisted_session_id: str | None = None
            evidence_status: Any = None
            qualifies_for_passport: bool | None = None
            evidence_checks: list[EvidenceCheckResponse] = []
            newly_earned: list[str] = []

            if is_final:
                saved_session, newly_earned = await _persist_verified_session_and_achievements(
                    student_id=student_id,
                    college_id=college_id,
                    topic=payload.topic,
                    transcript=payload.transcript,
                    duration_seconds=payload.duration_seconds,
                    input_mode="transcript_practice",
                    stt_provider="guided_transcript",
                    latency_ms=latency_ms,
                    environment=_resolve_settings(request).environment,
                )
                persisted_session_id = str(saved_session["session_id"])
                evidence_status = saved_session["evidence_status"]
                qualifies_for_passport = bool(saved_session["qualifies_for_passport"])
                evidence_checks = [
                    EvidenceCheckResponse(**check)
                    for check in saved_session.get("evidence_checks", [])
                ]
                # Use the single canonical persisted analysis so SSE & DB never diverge
                event = SpeakerBoothStreamEvent(
                    event_type=event_type,
                    chunk_index=idx,
                    total_chunks=total_chunks,
                    wpm=float(saved_session["wpm"]),
                    filler_words=[str(w) for w in saved_session.get("filler_words", [])],
                    filler_count=int(saved_session["filler_count"]),
                    clarity_score=int(saved_session["clarity_score"]),
                    confidence_score=int(saved_session["confidence_score"]),
                    confidence_tier=saved_session["confidence_tier"],
                    actionable_coach_tip=str(saved_session.get("actionable_coach_tip", "")),
                    latency_ms=latency_ms,
                    session_id=persisted_session_id,
                    pacing_score=int(saved_session.get("pacing_score", 0)),
                    structure_score=int(saved_session.get("structure_score", 0)),
                    vocabulary_diversity=float(saved_session.get("vocabulary_diversity", 0.0)),
                    evidence_status=evidence_status,
                    qualifies_for_passport=qualifies_for_passport,
                    evidence_checks=evidence_checks,
                    feedback_strengths=[
                        str(item) for item in saved_session.get("feedback_strengths", [])
                    ],
                    feedback_improvements=[
                        str(item) for item in saved_session.get("feedback_improvements", [])
                    ],
                    newly_earned_achievements=newly_earned,
                )
            else:
                event = SpeakerBoothStreamEvent(
                    event_type=event_type,
                    chunk_index=idx,
                    total_chunks=total_chunks,
                    wpm=analysis.wpm,
                    filler_words=analysis.filler_words,
                    filler_count=analysis.filler_count,
                    clarity_score=analysis.clarity_score,
                    confidence_score=analysis.confidence_score,
                    confidence_tier=analysis.confidence_tier,
                    actionable_coach_tip=analysis.actionable_coach_tip,
                    latency_ms=latency_ms,
                    session_id=persisted_session_id,
                    pacing_score=analysis.pacing_score,
                    structure_score=analysis.structure_score,
                    vocabulary_diversity=analysis.vocabulary_diversity,
                    evidence_status=evidence_status,
                    qualifies_for_passport=qualifies_for_passport,
                    evidence_checks=evidence_checks,
                    feedback_strengths=analysis.feedback_strengths,
                    feedback_improvements=analysis.feedback_improvements,
                    newly_earned_achievements=newly_earned,
                )
            yield _format_sse_frame(event)
            if not is_final:
                await asyncio.sleep(0.012)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/mint-badge",
    response_model=PublicPassportMintResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().passport_issue_rate_limit)
async def mint_speaker_booth_badge(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: SpeakerBadgeMintRequest,
    current_user: Annotated[AuthenticatedUser, Depends(_STUDENT_CSRF_GUARD)],
) -> PublicPassportMintResponse:
    """Mint an ES256 SD-JWT Growth Passport strictly from a verified, owned speaker session."""
    student_id, college_id = _require_student_identity(current_user)
    session_doc = await mongo_manager.get_speaker_session_by_id(
        session_id=payload.session_id,
        student_id=student_id,
        college_id=college_id,
    )
    if session_doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verified speaking session not found.",
        )

    if _resolve_settings(request).environment != "test" and (
        session_doc.get("input_mode") != "audio_upload"
        or session_doc.get("stt_provider") not in {"openai_whisper", "deepgram"}
        or not session_doc.get("audio_sha256")
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Independent server-side audio transcription is required for a verified badge.",
        )

    if not bool(session_doc.get("qualifies_for_passport", False)):
        failed_labels = [
            f"{check['label']} ({check['actual']}; need {check['requirement']})"
            for check in session_doc.get("evidence_checks", [])
            if isinstance(check, dict) and not check.get("passed", False)
        ]
        summary = "; ".join(failed_labels) if failed_labels else "Required evidence checks failed."
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=f"Session did not pass evidence verification checks: {summary}",
        )

    vault = await mongo_manager.get_student_vault(student_id=student_id, college_id=college_id)
    if vault is None:
        raise StudentNotFoundError(student_id)

    verified_tier: FluencyTier = session_doc["confidence_tier"]
    verified_clarity = int(session_doc["clarity_score"])
    badge_label = f"Speaker Booth · {verified_tier} ({verified_clarity}% Clarity)"

    persisted_earned = await mongo_manager.record_earned_badge(
        student_id=student_id,
        badge_label=badge_label,
        college_id=college_id,
    )
    persisted_circle_badges = [
        CIRCLE_ID_TO_BADGE.get(cid, cid) for cid in vault.get("joined_circles", [])
    ]
    unique_badges = list(dict.fromkeys([*persisted_earned, *persisted_circle_badges]))[:12]

    raw_private_email = vault.get("private_email")
    issue_payload = PassportIssueRequest(
        student_id=str(vault["student_id"]),
        college_id=str(vault.get("college_id") or college_id),
        display_alias=str(vault["display_alias"]),
        fluency_tier=verified_tier,
        streak_count=int(vault["streak_count"]),
        appreciation_points=int(vault["appreciation_points"]),
        circle_badges=unique_badges,
        # Strictly read from server vault / MongoDB — never supplied by or echoed to frontend
        private_demerit_points=int(vault["private_demerit_points"]),
        private_demerit_notes=list(vault["private_demerit_notes"]),
        private_email=str(raw_private_email) if raw_private_email is not None else None,
    )

    passport_id, full_sd_jwt = passport_authority.issue_growth_passport(issue_payload)
    public_token, disclosed_claims = passport_authority.create_public_presentation(
        full_sd_jwt=full_sd_jwt,
        disclose_claims=SPEAKER_BADGE_PUBLIC_CLAIMS,
    )
    verified = passport_authority.verify_presentation(public_token)
    public_url = passport_authority.build_public_passport_url(public_token)

    await mongo_manager.save_passport_record(
        passport_id=passport_id,
        student_id=issue_payload.student_id,
        college_id=str(issue_payload.college_id or college_id),
        issuer_credential=full_sd_jwt,
        public_presentation_token=public_token,
        fluency_tier=issue_payload.fluency_tier,
        streak_count=issue_payload.streak_count,
        appreciation_points=issue_payload.appreciation_points,
        circle_badges=issue_payload.circle_badges,
    )
    await mongo_manager.record_student_activity(
        student_id=student_id,
        college_id=college_id,
        activity_type="passport_minted",
        summary=f"Issued Growth Passport ({passport_id}) with verified {verified_tier} badge",
        metadata={
            "passport_id": passport_id,
            "source_session_id": payload.session_id,
            "fluency_tier": verified_tier,
        },
    )

    return PublicPassportMintResponse(
        passport_id=passport_id,
        issuer=passport_authority.issuer,
        public_presentation_token=public_token,
        public_passport_url=public_url,
        disclosed_claims=disclosed_claims,
        redacted_digest_count=int(verified["hidden_digest_count"]),
        fluency_tier=issue_payload.fluency_tier,
        streak_count=issue_payload.streak_count,
        appreciation_points=issue_payload.appreciation_points,
        circle_badges=issue_payload.circle_badges,
    )
