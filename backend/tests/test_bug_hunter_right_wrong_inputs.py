"""Bug Hunter remediation & Right vs Wrong Input regression tests (BE-BUG-1..10 & FE-BUG-2)."""

from __future__ import annotations

import json
import struct
import time
from typing import Any
from unittest.mock import patch

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import get_settings
from app.core.security import passport_authority
from app.db.mongodb import mongo_manager
from app.schemas.passport import PassportIssueRequest
from app.services.speech_analysis import analyze_speech, classify_fluency_tier
from tests.auth_helpers import make_https_client, register_student_session


def _build_valid_wav(num_samples: int = 256) -> bytes:
    """Create a valid 44+ byte RIFF/WAVE PCM header + audio payload."""
    data_size = num_samples * 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        16000,
        32000,
        2,
        16,
        b"data",
        data_size,
    )
    return header + (b"\x00\x01" * num_samples)


def _parse_sse_events(raw_text: str) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    for block in raw_text.split("\n\n"):
        lines = [line[5:].strip() for line in block.splitlines() if line.startswith("data:")]
        if lines:
            events.append(json.loads("\n".join(lines)))
    return events


@pytest.mark.anyio
async def test_be_bug_1_unverified_session_cannot_forge_tier_or_points_or_demote() -> None:
    """BE-BUG-1: Wrong short 2-word run cannot forge Keynote tier/points or demote earned tier."""
    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug1@campus.edu",
            display_alias="Bug One Student",
        )
        headers = reg["headers"]

        # WRONG input: 2-word / 0.8s trick payload (150 WPM -> Keynote in raw speech_analysis)
        trick = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            headers=headers,
            json={"topic": "Quick Trick", "transcript": "hello world", "duration_seconds": 0.8},
        )
        assert trick.status_code == 200
        events = _parse_sse_events(trick.text)
        assert events[-1]["evidence_status"] == "needs_practice"
        assert events[-1]["qualifies_for_passport"] is False

        # Vault must stay Foundations / 0 streak / 0 appreciation points (completed_sessions=1)
        state_after_trick = (await client.get("/api/v1/students/me/state")).json()
        assert state_after_trick["fluency_tier"] == "Foundations"
        assert state_after_trick["streak_count"] == 0
        assert state_after_trick["appreciation_points"] == 0
        assert state_after_trick["completed_sessions"] == 1

        # RIGHT input: structured 35-word run passes all 5 checks -> promotes tier & awards points
        valid_transcript = (
            "First, students struggle during thirty second interviews because they train silently. "
            "Second, our campus speaking studio turns live audio into clear pacing proof. "
            "Finally, hiring teams verify authentic speaking growth with zero private leaks."
        )
        good = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            headers=headers,
            json={
                "topic": "Startup Pitch",
                "transcript": valid_transcript,
                "duration_seconds": 16.0,
            },
        )
        assert good.status_code == 200
        good_events = _parse_sse_events(good.text)
        assert good_events[-1]["evidence_status"] == "verified"
        earned_tier = good_events[-1]["confidence_tier"]
        assert earned_tier in {"Articulate", "Persuasive", "Keynote"}

        state_after_good = (await client.get("/api/v1/students/me/state")).json()
        assert state_after_good["fluency_tier"] == earned_tier
        assert state_after_good["streak_count"] == 1
        assert state_after_good["appreciation_points"] > 0
        saved_points = state_after_good["appreciation_points"]

        # WRONG input afterwards (filler-heavy short warmup) MUST NOT demote earned tier or add pts
        warmup = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            headers=headers,
            json={
                "topic": "Messy Warmup",
                "transcript": "Um uh like basically actually hello world.",
                "duration_seconds": 18.0,
            },
        )
        assert warmup.status_code == 200
        state_after_warmup = (await client.get("/api/v1/students/me/state")).json()
        assert state_after_warmup["fluency_tier"] == earned_tier
        assert state_after_warmup["appreciation_points"] == saved_points
        assert state_after_warmup["streak_count"] == 1


@pytest.mark.anyio
async def test_be_bug_2_upstream_stt_timeout_and_malformed_json_return_503_or_422() -> None:
    """BE-BUG-2: Upstream STT network/timeout/null/empty-channels errors never crash with 500."""
    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug2@campus.edu",
            display_alias="STT Resilience",
        )
        headers = reg["headers"]
        wav_bytes = _build_valid_wav()

        settings = get_settings()
        original_provider = settings.stt_provider
        original_dg = settings.deepgram_api_key
        try:
            settings.stt_provider = "deepgram"
            settings.deepgram_api_key = SecretStr("test-deepgram-key")

            # 1. Upstream timeout -> clean 503 (never 500)
            class _FakeClient:
                def __init__(self, result: Any, exc: Exception | None = None) -> None:
                    self._result = result
                    self._exc = exc

                async def __aenter__(self) -> _FakeClient:
                    return self

                async def __aexit__(self, *_args: Any) -> None:
                    return None

                async def post(self, *_args: Any, **_kwargs: Any) -> Any:
                    if self._exc is not None:
                        raise self._exc
                    return self._result

            with patch(
                "app.services.transcription.httpx.AsyncClient",
                return_value=_FakeClient(None, httpx.ReadTimeout("slow")),
            ):
                res_timeout = await client.post(
                    "/api/v1/speaker-booth/sessions/audio",
                    headers=headers,
                    files={"audio": ("clip.wav", wav_bytes, "audio/wav")},
                    data={"topic": "Timeout Resilience Test", "duration_seconds": "15.0"},
                )
                assert res_timeout.status_code == 503

            # 2. Deepgram returns empty channels=[] -> clean 422 (never IndexError 500)
            empty_resp = httpx.Response(200, json={"results": {"channels": []}})
            with patch(
                "app.services.transcription.httpx.AsyncClient",
                return_value=_FakeClient(empty_resp),
            ):
                res_empty = await client.post(
                    "/api/v1/speaker-booth/sessions/audio",
                    headers=headers,
                    files={"audio": ("clip.wav", wav_bytes, "audio/wav")},
                    data={"topic": "Empty Channels Test", "duration_seconds": "15.0"},
                )
                assert res_empty.status_code == 422

            # 3. Deepgram returns {"transcript": null} -> clean 422 (never literal "None")
            null_resp = httpx.Response(
                200, json={"results": {"channels": [{"alternatives": [{"transcript": None}]}]}}
            )
            with patch(
                "app.services.transcription.httpx.AsyncClient",
                return_value=_FakeClient(null_resp),
            ):
                res_null = await client.post(
                    "/api/v1/speaker-booth/sessions/audio",
                    headers=headers,
                    files={"audio": ("clip.wav", wav_bytes, "audio/wav")},
                    data={"topic": "Null Transcript Test", "duration_seconds": "15.0"},
                )
                assert res_null.status_code == 422
        finally:
            settings.stt_provider = original_provider
            settings.deepgram_api_key = original_dg


@pytest.mark.anyio
async def test_be_bug_3_and_10_blank_inputs_rejected_and_extreme_wpm_bounded() -> None:
    """BE-BUG-3 & BE-BUG-10: Blank speech returns 0/422; extreme WPM stays Foundations."""
    blank_analysis = analyze_speech("     ", 10.0)
    assert blank_analysis.word_count == 0
    assert blank_analysis.confidence_score == 0
    assert blank_analysis.clarity_score == 0
    assert classify_fluency_tier(wpm=30000.0, filler_ratio=0.0) == "Foundations"
    assert classify_fluency_tier(wpm=145.0, filler_ratio=0.0) == "Keynote"

    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug3@campus.edu",
            display_alias="Blank Input Tester",
        )
        headers = reg["headers"]

        res_analyze = await client.post(
            "/api/v1/speaker-booth/analyze",
            headers=headers,
            json={"transcript_chunk": "   ", "elapsed_seconds": 5.0},
        )
        assert res_analyze.status_code == 422

        res_stream = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            headers=headers,
            json={"topic": "    ", "transcript": "       ", "duration_seconds": 10.0},
        )
        assert res_stream.status_code == 422

        res_audio = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            headers=headers,
            files={"audio": ("clip.wav", _build_valid_wav(), "audio/wav")},
            data={
                "topic": "     ",
                "duration_seconds": "15.0",
                "fallback_transcript": "First valid sentence with clear pacing.",
            },
        )
        assert res_audio.status_code == 422


@pytest.mark.anyio
async def test_be_bug_4_malformed_origin_header_returns_403_not_500() -> None:
    """BE-BUG-4: Malformed IPv6 Origin/Referer headers cleanly reject with HTTP 403."""
    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug4@campus.edu",
            display_alias="Origin Guard",
        )
        bad_headers = {
            "Origin": "http://[invalid",
            "X-CSRF-Token": reg["csrf_token"],
        }
        res = await client.post(
            "/api/v1/students/me/circles",
            headers=bad_headers,
            json={"circle_id": "startup-launchpad", "action": "join"},
        )
        assert res.status_code == 403


@pytest.mark.anyio
async def test_be_bug_5_multispace_fillers_consistent_between_sse_and_db() -> None:
    """BE-BUG-5: Multi-space & newline fillers ('you  know', 'sort\\nof') match SSE & saved DB."""
    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug5@campus.edu",
            display_alias="Filler Consistency",
        )
        headers = reg["headers"]
        transcript = (
            "First, you  know our team built this platform, sort\nof quickly, "
            "and kind  of scaled across thirty active campus speaking circles today."
        )
        res = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            headers=headers,
            json={
                "topic": "Whitespace Filler Test",
                "transcript": transcript,
                "duration_seconds": 12.0,
            },
        )
        assert res.status_code == 200
        final_event = _parse_sse_events(res.text)[-1]
        assert final_event["filler_count"] == 3

        session_detail = (
            await client.get(f"/api/v1/speaker-booth/sessions/{final_event['session_id']}")
        ).json()
        assert session_detail["filler_count"] == final_event["filler_count"]
        assert session_detail["clarity_score"] == final_event["clarity_score"]


@pytest.mark.anyio
async def test_be_bug_7_and_9_expired_present_and_sd_jwt_framing_rejected() -> None:
    """BE-BUG-7 & BE-BUG-9: Expired credentials fail /present; bad SD-JWT framing fails /verify."""
    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug79@campus.edu",
            display_alias="SD-JWT Strictness",
        )
        headers = reg["headers"]

        mint = await client.post("/api/v1/students/me/passport/mint", headers=headers)
        assert mint.status_code == 201
        token = mint.json()["public_presentation_token"]

        # RIGHT: untouched token verifies cleanly
        ok = await client.post("/api/v1/passport/verify", json={"presentation_token": token})
        assert ok.status_code == 200
        assert ok.json()["verified"] is True

        # WRONG (BE-BUG-9): truncated trailing '~'
        no_trailing = token.rstrip("~")
        res_trunc = await client.post(
            "/api/v1/passport/verify", json={"presentation_token": no_trailing}
        )
        assert res_trunc.status_code == 401

        # WRONG (BE-BUG-9): forged trailing KB-JWT garbage after final '~'
        res_garbage = await client.post(
            "/api/v1/passport/verify",
            json={"presentation_token": f"{token}FORGED_KB_JWT_GARBAGE"},
        )
        assert res_garbage.status_code == 401

        # WRONG (BE-BUG-9): zero-disclosure token '<jwt>~'
        raw_jwt = token.split("~", maxsplit=1)[0]
        res_zero = await client.post(
            "/api/v1/passport/verify", json={"presentation_token": f"{raw_jwt}~"}
        )
        assert res_zero.status_code == 401

        # WRONG (BE-BUG-7): expired credential rejected by POST /api/v1/passport/present (HTTP 400)
        with patch("app.core.security.time.time", return_value=time.time() - 10_000_000):
            expired_id, expired_full = passport_authority.issue_growth_passport(
                PassportIssueRequest(
                    student_id=reg["student_id"],
                    college_id=reg["college_id"],
                    display_alias="SD-JWT Strictness",
                    fluency_tier="Keynote",
                    streak_count=5,
                    appreciation_points=100,
                    circle_badges=[],
                    private_demerit_points=0,
                    private_demerit_notes=[],
                    private_email="bug79@campus.edu",
                )
            )
        await mongo_manager.save_passport_record(
            passport_id=expired_id,
            student_id=reg["student_id"],
            college_id=reg["college_id"],
            issuer_credential=expired_full,
            fluency_tier="Keynote",
            streak_count=5,
            appreciation_points=100,
            circle_badges=[],
        )
        res_expired_present = await client.post(
            "/api/v1/passport/present",
            headers=headers,
            json={"passport_id": expired_id, "disclose_claims": ["fluency_tier"]},
        )
        assert res_expired_present.status_code == 400
        assert "expired" in res_expired_present.json()["detail"].lower()


@pytest.mark.anyio
async def test_be_bug_8_mime_to_magic_byte_binding_blocks_spoofed_audio() -> None:
    """BE-BUG-8: 4-byte OggS sent as audio/webm & plain text renamed .wav fail with HTTP 415."""
    async with make_https_client() as client:
        reg = await register_student_session(
            client,
            email="bug8@campus.edu",
            display_alias="Audio Container Guard",
        )
        headers = reg["headers"]
        valid_text = (
            "First, millions of college students freeze during thirty second interviews because "
            "they never rehearse aloud with structured feedback. Second, InteractUp converts live "
            "audio clips into verified cadence, clarity, and rhetorical structure credentials."
        )

        # WRONG 1: 4-byte OggS stub declared as audio/webm -> 415
        spoof_mime = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            headers=headers,
            files={"audio": ("fake.webm", b"OggS", "audio/webm")},
            data={
                "topic": "Spoofed MIME",
                "duration_seconds": "15.0",
                "fallback_transcript": valid_text,
            },
        )
        assert spoof_mime.status_code == 415

        # WRONG 2: Plain text renamed to .wav -> 415
        spoof_txt = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            headers=headers,
            files={
                "audio": (
                    "fake.wav",
                    b"this is not a real wave audio file at all" * 3,
                    "audio/wav",
                )
            },
            data={
                "topic": "Spoofed WAV",
                "duration_seconds": "15.0",
                "fallback_transcript": valid_text,
            },
        )
        assert spoof_txt.status_code == 415

        # RIGHT: genuine 44+ byte RIFF/WAVE PCM file declared as audio/wav -> 201 verified
        good = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            headers=headers,
            files={"audio": ("real.wav", _build_valid_wav(), "audio/wav")},
            data={
                "topic": "Valid Audio Proof",
                "duration_seconds": "16.0",
                "fallback_transcript": valid_text,
            },
        )
        assert good.status_code == 201
        assert good.json()["evidence_status"] == "verified"


@pytest.mark.anyio
async def test_fe_bug_2_session_bootstrap_endpoint_returns_200_logged_out_and_restores_csrf() -> (
    None
):
    """FE-BUG-2: /auth/session returns 200 logged-out and restores user+csrf logged-in."""
    async with make_https_client() as client:
        anon = await client.get("/api/v1/auth/session")
        assert anon.status_code == 200
        assert anon.json() == {"authenticated": False, "user": None, "csrf_token": None}

        reg = await register_student_session(
            client,
            email="bootstrap@campus.edu",
            display_alias="Bootstrap Student",
        )
        authed = await client.get("/api/v1/auth/session")
        assert authed.status_code == 200
        body = authed.json()
        assert body["authenticated"] is True
        assert body["user"]["display_alias"] == "Bootstrap Student"
        assert body["csrf_token"] == reg["csrf_token"]
