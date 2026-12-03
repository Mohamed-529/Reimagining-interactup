"""Rate-limited AI Speaker Booth diagnostic endpoints (JSON, SSE streaming & SD-JWT badge mint)."""

from __future__ import annotations

import asyncio
import re
import time
from collections.abc import AsyncIterator

from fastapi import APIRouter, Request, Response, status
from fastapi.responses import StreamingResponse

from app.core.config import get_settings
from app.core.security import (
    limiter,
    passport_authority,
    set_passport_session_cookie,
)
from app.db.mongodb import CIRCLE_ID_TO_BADGE, StudentNotFoundError, mongo_manager
from app.schemas.passport import (
    FluencyTier,
    PassportIssueRequest,
    PublicPassportMintResponse,
    SpeakerBadgeMintRequest,
    SpeakerBoothAnalyzeRequest,
    SpeakerBoothAnalyzeResponse,
    SpeakerBoothStreamEvent,
    SpeakerBoothStreamRequest,
)

router = APIRouter(prefix="/speaker-booth", tags=["speaker-booth"])

FILLER_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("um", re.compile(r"\bum+\b", re.IGNORECASE)),
    ("uh", re.compile(r"\buh+\b", re.IGNORECASE)),
    ("like", re.compile(r"\blike\b", re.IGNORECASE)),
    ("basically", re.compile(r"\bbasically\b", re.IGNORECASE)),
    ("actually", re.compile(r"\bactually\b", re.IGNORECASE)),
    ("you know", re.compile(r"\byou know\b", re.IGNORECASE)),
)

SPEAKER_BADGE_PUBLIC_CLAIMS: tuple[str, ...] = (
    "fluency_tier",
    "streak_count",
    "appreciation_points",
    "circle_badges",
)


def _classify_fluency_tier(wpm: float, filler_ratio: float) -> FluencyTier:
    if 120.0 <= wpm <= 168.0 and filler_ratio <= 0.025:
        return "Keynote"
    if 105.0 <= wpm <= 185.0 and filler_ratio <= 0.06:
        return "Persuasive"
    if wpm >= 80.0 and filler_ratio <= 0.12:
        return "Articulate"
    return "Foundations"


def _compute_metrics(
    transcript: str,
    elapsed_seconds: float,
) -> tuple[float, list[str], int, int, FluencyTier, str]:
    words = re.findall(r"[A-Za-z0-9']+", transcript)
    word_count = len(words)
    wpm = round((word_count / elapsed_seconds) * 60.0, 1) if word_count > 0 else 0.0

    detected_fillers: list[str] = []
    for label, pattern in FILLER_PATTERNS:
        matches = pattern.findall(transcript)
        detected_fillers.extend([label] * len(matches))

    filler_count = len(detected_fillers)
    filler_ratio = (filler_count / word_count) if word_count > 0 else 1.0

    clarity_penalty = min(55, filler_count * 9)
    clarity_score = max(25, min(100, 100 - clarity_penalty))

    pace_penalty = 0 if 115.0 <= wpm <= 170.0 else min(30, int(abs(wpm - 142.0) * 0.35))
    confidence_score = max(15, min(100, 100 - pace_penalty - min(42, filler_count * 7)))
    tier = _classify_fluency_tier(wpm=wpm, filler_ratio=filler_ratio)

    if filler_count >= 3:
        top_filler = detected_fillers[0]
        coach_tip = (
            f"Replace '{top_filler}' pauses with a deliberate 0.5s silent breath "
            "to sharpen executive authority."
        )
    elif wpm > 170.0:
        coach_tip = (
            "Pace ran hot above 170 WPM—anchor your key proof point with a slow deliberate beat."
        )
    elif wpm < 110.0:
        coach_tip = (
            "Pick up opening momentum toward 135 WPM to hook listeners within the first 5 seconds."
        )
    else:
        coach_tip = (
            "Crisp executive cadence and clean phrasing—ready to mint into your Growth Passport."
        )

    return wpm, detected_fillers, clarity_score, confidence_score, tier, coach_tip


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


@router.post("/analyze", response_model=SpeakerBoothAnalyzeResponse)
@limiter.limit(lambda: get_settings().speaker_booth_rate_limit)
async def analyze_speech_chunk(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: SpeakerBoothAnalyzeRequest,
) -> SpeakerBoothAnalyzeResponse:
    """Analyze a single transcript chunk for WPM pace, filler words, and confidence score."""
    wpm, detected_fillers, _, confidence_score, tier, _ = _compute_metrics(
        transcript=payload.transcript_chunk,
        elapsed_seconds=payload.elapsed_seconds,
    )

    return SpeakerBoothAnalyzeResponse(
        words_per_minute=wpm,
        filler_word_count=len(detected_fillers),
        detected_fillers=detected_fillers,
        confidence_score=confidence_score,
        suggested_fluency_tier=tier,
    )


@router.post("/analyze-stream")
@limiter.limit(lambda: get_settings().speaker_booth_rate_limit)
async def analyze_speech_stream(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: SpeakerBoothStreamRequest,
) -> StreamingResponse:
    """Stream progressive AI Speaker Booth diagnostics via Server-Sent Events in <250ms."""
    vault = await mongo_manager.get_student_vault(student_id=payload.student_id)
    if vault is None:
        raise StudentNotFoundError(payload.student_id)

    started = time.perf_counter()
    segments = _split_progressive_segments(payload.transcript)
    total_chunks = len(segments)

    async def event_generator() -> AsyncIterator[str]:
        for idx, cumulative_text in enumerate(segments, start=1):
            fraction = idx / total_chunks
            elapsed_slice = max(0.5, payload.duration_seconds * fraction)
            wpm, fillers, clarity, confidence, tier, coach_tip = _compute_metrics(
                transcript=cumulative_text,
                elapsed_seconds=elapsed_slice,
            )
            latency_ms = round((time.perf_counter() - started) * 1000.0, 2)
            is_final = idx == total_chunks
            event_type = "final_summary" if is_final else "chunk_metrics"
            event = SpeakerBoothStreamEvent(
                event_type=event_type,
                chunk_index=idx,
                total_chunks=total_chunks,
                wpm=wpm,
                filler_words=fillers,
                filler_count=len(fillers),
                clarity_score=clarity,
                confidence_score=confidence,
                confidence_tier=tier,
                actionable_coach_tip=coach_tip,
                latency_ms=latency_ms,
            )
            if is_final:
                await mongo_manager.record_speaker_session(
                    student_id=payload.student_id,
                    topic=payload.topic,
                    wpm=wpm,
                    filler_count=len(fillers),
                    clarity_score=clarity,
                    confidence_score=confidence,
                    confidence_tier=tier,
                    latency_ms=latency_ms,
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


async def mint_speaker_badge_passport(
    payload: SpeakerBadgeMintRequest,
    response: Response,
) -> PublicPassportMintResponse:
    """Mint a verified Speaker Booth badge into an SD-JWT using persisted MongoDB student state."""
    vault = await mongo_manager.get_student_vault(student_id=payload.student_id)
    if vault is None:
        raise StudentNotFoundError(payload.student_id)

    badge_label = f"Speaker Booth · {payload.fluency_tier} ({payload.clarity_score}% Clarity)"
    persisted_earned = await mongo_manager.record_earned_badge(
        student_id=payload.student_id,
        badge_label=badge_label,
    )
    persisted_circle_badges = [
        CIRCLE_ID_TO_BADGE.get(cid, cid) for cid in vault.get("joined_circles", [])
    ]
    unique_badges = list(
        dict.fromkeys([*persisted_earned, *persisted_circle_badges, *payload.circle_badges])
    )[:12]

    effective_streak = max(int(vault["streak_count"]), payload.streak_count)
    effective_points = max(int(vault["appreciation_points"]), payload.appreciation_points)
    raw_private_email = vault.get("private_email")

    issue_payload = PassportIssueRequest(
        student_id=str(vault["student_id"]),
        display_alias=str(vault["display_alias"]),
        fluency_tier=payload.fluency_tier,
        streak_count=effective_streak,
        appreciation_points=effective_points,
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
        issuer_credential=full_sd_jwt,
        public_presentation_token=public_token,
        fluency_tier=issue_payload.fluency_tier,
        streak_count=issue_payload.streak_count,
        appreciation_points=issue_payload.appreciation_points,
        circle_badges=issue_payload.circle_badges,
    )
    set_passport_session_cookie(response=response, passport_id=passport_id)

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


@router.post(
    "/mint-badge",
    response_model=PublicPassportMintResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit(lambda: get_settings().passport_issue_rate_limit)
async def mint_speaker_booth_badge(
    request: Request,  # noqa: ARG001 - required by SlowAPI limiter
    payload: SpeakerBadgeMintRequest,
    response: Response,
) -> PublicPassportMintResponse:
    """Convert a Speaker Booth diagnostic run into a zero-leak ES256 SD-JWT Growth Passport."""
    return await mint_speaker_badge_passport(payload=payload, response=response)
