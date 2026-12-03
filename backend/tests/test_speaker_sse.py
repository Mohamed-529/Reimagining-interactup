"""Async Pytest suite for authenticated FastAPI SSE Speaker Booth & DB-derived badge minting."""

from __future__ import annotations

import json
import time
from typing import Any

import pytest
from httpx import AsyncClient

from tests.auth_helpers import register_student_session, seed_role_session


def _parse_sse_events(raw_body: str) -> list[tuple[str, dict[str, Any]]]:
    """Parse RFC text/event-stream frames into (event_name, json_payload) pairs."""
    frames: list[tuple[str, dict[str, Any]]] = []
    for block in raw_body.strip().split("\n\n"):
        event_name = ""
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event_name = line.removeprefix("event:").strip()
            elif line.startswith("data:"):
                data_lines.append(line.removeprefix("data:").strip())
        if event_name and data_lines:
            parsed: dict[str, Any] = json.loads("\n".join(data_lines))
            frames.append((event_name, parsed))
    return frames


@pytest.mark.asyncio
async def test_sse_stream_emits_progressive_diagnostics_under_250ms(
    async_client: AsyncClient,
) -> None:
    """Verify progressive SSE frames, accurate filler/WPM math, session_id & <250ms latency."""
    ctx = await register_student_session(
        async_client,
        email="surya.m@campus.edu",
        display_alias="Surya M.",
    )
    transcript = (
        "Um today we are basically solving campus stage fright by turning thirty second pitches "
        "into live measurable speaking fluency. Like most students actually freeze on stage "
        "because nobody gives immediate feedback without public embarrassment."
    )
    started = time.perf_counter()
    resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Fix campus stage fear in 30 seconds",
            "transcript": transcript,
            "duration_seconds": 15.0,
        },
        headers=ctx["headers"],
    )
    elapsed_ms = (time.perf_counter() - started) * 1000.0

    assert resp.status_code == 200
    assert resp.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse_events(resp.text)
    assert len(events) == 3
    assert [name for name, _ in events] == ["chunk_metrics", "chunk_metrics", "final_summary"]

    final_payload = events[-1][1]
    assert final_payload["event_type"] == "final_summary"
    assert final_payload["chunk_index"] == 3
    assert final_payload["total_chunks"] == 3
    assert str(final_payload["session_id"]).startswith("ses_")

    # Verify exact filler word extraction across all tracked fillers
    assert sorted(final_payload["filler_words"]) == ["actually", "basically", "like", "um"]
    assert final_payload["filler_count"] == 4

    # 35 words over 15.0s = 140.0 WPM
    assert 135.0 <= final_payload["wpm"] <= 145.0
    assert 0 <= final_payload["clarity_score"] <= 100
    assert final_payload["confidence_tier"] in {
        "Foundations",
        "Articulate",
        "Persuasive",
        "Keynote",
    }
    assert len(final_payload["actionable_coach_tip"]) >= 12
    assert final_payload["latency_ms"] < 250.0
    assert elapsed_ms < 500.0


@pytest.mark.asyncio
async def test_sse_clean_keynote_pitch_reaches_keynote_tier(async_client: AsyncClient) -> None:
    """A zero-filler pitch at ~140 WPM earns Keynote fluency tier and high clarity."""
    ctx = await register_student_session(
        async_client,
        email="kavya.r@campus.edu",
        display_alias="Kavya R.",
    )
    transcript = (
        "Every student deserves a private obsidian podium to test ideas aloud before facing "
        "recruiters. InteractUp turns thirty seconds of spontaneous speech into verifiable "
        "fluency credentials while shielding coaching mistakes behind selective disclosure "
        "cryptography so growth feels safe."
    )
    resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Pitch InteractUp in 30 seconds",
            "transcript": transcript,
            "duration_seconds": 17.0,
        },
        headers=ctx["headers"],
    )
    assert resp.status_code == 200
    events = _parse_sse_events(resp.text)
    final_payload = events[-1][1]

    assert final_payload["filler_count"] == 0
    assert final_payload["filler_words"] == []
    assert final_payload["clarity_score"] == 100
    assert final_payload["confidence_tier"] == "Keynote"
    assert str(final_payload["session_id"]).startswith("ses_")


@pytest.mark.asyncio
async def test_sse_strict_pydantic_rejects_invalid_payloads(async_client: AsyncClient) -> None:
    """Strict Pydantic v2 rejects spoofed student_id, coercion, negative durations & extra keys."""
    ctx = await register_student_session(
        async_client,
        email="strict.sse@campus.edu",
        display_alias="Strict SSE",
    )

    spoofed_student_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "student_id": "stu_victim_999",
            "topic": "Test topic",
            "transcript": "Hello world speaking test transcript.",
            "duration_seconds": 10.0,
        },
        headers=ctx["headers"],
    )
    assert spoofed_student_resp.status_code == 422

    coercion_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Test topic",
            "transcript": "Hello world speaking test transcript.",
            "duration_seconds": "15.0",
        },
        headers=ctx["headers"],
    )
    assert coercion_resp.status_code == 422

    negative_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Test topic",
            "transcript": "Hello world speaking test transcript.",
            "duration_seconds": -2.0,
        },
        headers=ctx["headers"],
    )
    assert negative_resp.status_code == 422

    extra_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Test topic",
            "transcript": "Hello world speaking test transcript.",
            "duration_seconds": 10.0,
            "unexpected_flag": True,
        },
        headers=ctx["headers"],
    )
    assert extra_resp.status_code == 422


@pytest.mark.asyncio
async def test_sse_endpoint_enforces_slowapi_rate_limit(async_client: AsyncClient) -> None:
    """Verify SlowAPI enforces 10/minute throttling on the SSE diagnostic stream endpoint."""
    ctx = await register_student_session(
        async_client,
        email="rohan.t@campus.edu",
        display_alias="Rohan T.",
    )
    body = {
        "topic": "Startup elevator pitch",
        "transcript": "Clear structured speaking builds trust fast with hiring teams.",
        "duration_seconds": 6.0,
    }
    statuses: list[int] = []
    for _ in range(11):
        resp = await async_client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json=body,
            headers=ctx["headers"],
        )
        statuses.append(resp.status_code)

    assert statuses[:10] == [200] * 10
    assert statuses[10] == 429


@pytest.mark.asyncio
async def test_mint_speaker_badge_into_verifiable_sd_jwt_passport(
    async_client: AsyncClient,
) -> None:
    """Verify Speaker Booth badges mint strictly from verified DB sessions while sealing PII."""
    ctx = await seed_role_session(
        async_client,
        role="student",
        email="ananya.private.pii@campus.edu",
        display_alias="Ananya K.",
        private_demerit_points=4,
        private_demerit_notes=["Confidential coaching note: pacing practice"],
    )

    sse_resp = await async_client.post(
        "/api/v1/speaker-booth/analyze-stream",
        json={
            "topic": "Pitch InteractUp in 30 seconds",
            "transcript": (
                "Every student deserves a private obsidian podium to test ideas aloud before "
                "facing recruiters. InteractUp turns thirty seconds of spontaneous speech into "
                "verifiable fluency credentials while shielding coaching mistakes safely."
            ),
            "duration_seconds": 15.0,
        },
        headers=ctx["headers"],
    )
    assert sse_resp.status_code == 200
    events = _parse_sse_events(sse_resp.text)
    session_id = str(events[-1][1]["session_id"])

    mint_resp = await async_client.post(
        "/api/v1/speaker-booth/mint-badge",
        json={"session_id": session_id},
        headers=ctx["headers"],
    )
    assert mint_resp.status_code == 201

    issued = mint_resp.json()
    public_token: str = issued["public_presentation_token"]

    verify_resp = await async_client.post(
        "/api/v1/passport/verify",
        json={"presentation_token": public_token},
    )
    assert verify_resp.status_code == 200
    verified = verify_resp.json()

    assert verified["verified"] is True
    assert verified["disclosed_claims"]["fluency_tier"] == "Keynote"
    assert verified["disclosed_claims"]["streak_count"] == 1
    assert any("Speaker Booth" in badge for badge in verified["disclosed_claims"]["circle_badges"])
    assert "private_demerit_points" not in verified["disclosed_claims"]
    assert "private_email" not in verified["disclosed_claims"]
    assert "private_demerit" not in public_token.lower()
