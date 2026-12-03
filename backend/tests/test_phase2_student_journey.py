"""Phase 2 tests: audio upload/STT, evidence verification, session history & achievements."""

from __future__ import annotations

import hashlib
import io
import json
import secrets
import struct
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.db.mongodb import mongo_manager
from app.services.transcription import SpeechTranscriptionService, validate_audio_upload
from tests.auth_helpers import (
    make_https_client,
    register_student_session,
    seed_role_session,
)


def _build_valid_wav_bytes(sample_count: int = 256) -> bytes:
    """Build a minimal syntactically valid PCM RIFF/WAVE audio file."""
    data_size = sample_count * 2
    buf = io.BytesIO()
    buf.write(b"RIFF")
    buf.write(struct.pack("<I", 36 + data_size))
    buf.write(b"WAVE")
    buf.write(b"fmt ")
    buf.write(struct.pack("<IHHIIHH", 16, 1, 1, 16000, 32000, 2, 16))
    buf.write(b"data")
    buf.write(struct.pack("<I", data_size))
    buf.write(b"\x00\x01" * sample_count)
    return buf.getvalue()


def _extract_final_sse(raw_sse: str) -> dict[str, Any]:
    for block in raw_sse.strip().split("\n\n"):
        if "event: final_summary" in block:
            for line in block.splitlines():
                if line.startswith("data:"):
                    return dict(json.loads(line.removeprefix("data:").strip()))
    raise AssertionError("Missing final_summary frame")


@pytest.mark.asyncio
async def test_audio_upload_security_validation_and_hybrid_provenance() -> None:
    """Audio upload blocks spoofing/empty/oversized files and verifies real WAV SHA-256 evidence."""
    async with make_https_client() as client, make_https_client() as anon:
        wav_bytes = _build_valid_wav_bytes()
        expected_sha256 = hashlib.sha256(wav_bytes).hexdigest()

        # 1. Unauthenticated upload -> 401
        unauth = await anon.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("pitch.wav", wav_bytes, "audio/wav")},
            data={"topic": "Pitch", "duration_seconds": "15.0"},
        )
        assert unauth.status_code == 401

        ctx = await register_student_session(
            client,
            email="audio.student@campus.edu",
            display_alias="Audio Student",
        )

        # 2. Missing CSRF header -> 403
        no_csrf = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("pitch.wav", wav_bytes, "audio/wav")},
            data={"topic": "Pitch", "duration_seconds": "15.0"},
            headers={"Origin": "http://localhost:5173"},
        )
        assert no_csrf.status_code == 403

        # 3. Empty file -> 400
        empty_resp = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("empty.wav", b"", "audio/wav")},
            data={"topic": "Pitch", "duration_seconds": "15.0"},
            headers=ctx["headers"],
        )
        assert empty_resp.status_code == 400

        # 4. Disallowed MIME type -> 415
        bad_mime = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("evil.html", b"<html><script>alert(1)</script></html>", "text/html")},
            data={"topic": "Pitch", "duration_seconds": "15.0"},
            headers=ctx["headers"],
        )
        assert bad_mime.status_code == 415

        # 5. Spoofed audio MIME with non-audio container magic bytes -> 415
        spoofed = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("fake.webm", b"MZ\x90\x00not-real-audio-bytes", "audio/webm")},
            data={"topic": "Pitch", "duration_seconds": "15.0"},
            headers=ctx["headers"],
        )
        assert spoofed.status_code == 415

        # 6. Oversized upload exceeding max_audio_upload_bytes -> 413
        with pytest.raises(Exception, match="maximum limit"):
            validate_audio_upload(
                raw_bytes=b"RIFF" + b"\x00" * 4 + b"WAVE" + b"\x00" * 20_000,
                content_type="audio/wav",
                filename="huge.wav",
                max_bytes=16_384,
            )

        # 7. Real WAV audio with NO STT API key and NO fallback transcript -> 503 (never fabricates)
        no_stt = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("pitch.wav", wav_bytes, "audio/wav")},
            data={"topic": "Pitch without STT", "duration_seconds": "15.0"},
            headers=ctx["headers"],
        )
        assert no_stt.status_code == 503

        # 8. Real WAV audio + live browser speech transcript -> 201 verified with SHA-256 provenance
        strong_transcript = (
            "First, millions of college students freeze during thirty second interviews because "
            "they never rehearse aloud with structured feedback. Instead, InteractUp turns every "
            "real audio pitch into measurable pacing, clarity, and rhetorical structure scores "
            "that verify authentic communication mastery for hiring teams."
        )
        ok_resp = await client.post(
            "/api/v1/speaker-booth/sessions/audio",
            files={"audio": ("pitch.wav", wav_bytes, "audio/wav")},
            data={
                "topic": "Pitch InteractUp to campus deans",
                "duration_seconds": "18.5",
                "fallback_transcript": strong_transcript,
            },
            headers=ctx["headers"],
        )
        assert ok_resp.status_code == 201
        detail = ok_resp.json()
        assert detail["session_id"].startswith("ses_")
        assert detail["input_mode"] == "audio_upload"
        assert detail["stt_provider"] == "web_speech_hybrid"
        assert detail["audio_sha256"] == expected_sha256
        assert detail["audio_mime_type"] == "audio/wav"
        assert detail["audio_bytes"] == len(wav_bytes)
        assert detail["evidence_status"] == "verified"
        assert detail["qualifies_for_passport"] is True
        assert len(detail["evidence_checks"]) == 5
        assert all(check["passed"] for check in detail["evidence_checks"])
        assert detail["pacing_score"] >= 85
        assert detail["structure_score"] >= 65
        assert len(detail["feedback_strengths"]) >= 1
        assert len(detail["feedback_improvements"]) >= 1

        # Verify achievements unlocked strictly from verified audio evidence
        unlocked = set(detail["newly_earned_achievements"])
        assert {
            "First Verified Pitch",
            "Clarity Commander (85%+)",
            "Keynote Cadence",
            "Live Audio Verified",
        }.issubset(unlocked)

        # Verify minted Growth Passport automatically embeds those verified achievements
        mint_resp = await client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={"session_id": detail["session_id"]},
            headers=ctx["headers"],
        )
        assert mint_resp.status_code == 201
        badges = mint_resp.json()["circle_badges"]
        assert "Live Audio Verified" in badges
        assert "First Verified Pitch" in badges


@pytest.mark.asyncio
async def test_stt_provider_adapters_openai_whisper_and_deepgram(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify OpenAI Whisper and Deepgram STT adapters send real auth headers and parse text."""
    wav_bytes = _build_valid_wav_bytes()
    artifact = validate_audio_upload(
        raw_bytes=wav_bytes,
        content_type="audio/wav",
        filename="sample.wav",
        max_bytes=5_242_880,
    )
    service = SpeechTranscriptionService()
    captured_requests: list[dict[str, Any]] = []

    async def _fake_post(
        _self: httpx.AsyncClient,
        url: str,
        **kwargs: Any,
    ) -> httpx.Response:
        captured_requests.append({"url": url, "kwargs": kwargs})
        req = httpx.Request("POST", url)
        if "openai.com" in url:
            return httpx.Response(
                200,
                request=req,
                json={"text": "Whisper verified transcript with strong structure."},
            )
        return httpx.Response(
            200,
            request=req,
            json={
                "results": {
                    "channels": [
                        {"alternatives": [{"transcript": "Deepgram nova transcript output."}]}
                    ]
                }
            },
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", _fake_post)
    secret_val = secrets.token_urlsafe(32)

    openai_settings = Settings(
        _env_file=None,
        environment="test",
        allow_in_memory_fallback=True,
        session_secret=secret_val,
        stt_provider="openai_whisper",
        openai_api_key="sk-test-whisper-key",
    )
    whisper_res = await service.transcribe_audio(artifact=artifact, settings=openai_settings)
    assert whisper_res.stt_provider == "openai_whisper"
    assert whisper_res.transcript == "Whisper verified transcript with strong structure."
    assert captured_requests[-1]["url"] == "https://api.openai.com/v1/audio/transcriptions"
    assert (
        captured_requests[-1]["kwargs"]["headers"]["Authorization"] == "Bearer sk-test-whisper-key"
    )

    deepgram_settings = Settings(
        _env_file=None,
        environment="test",
        allow_in_memory_fallback=True,
        session_secret=secret_val,
        stt_provider="deepgram",
        deepgram_api_key="dg-test-key",
    )
    dg_res = await service.transcribe_audio(artifact=artifact, settings=deepgram_settings)
    assert dg_res.stt_provider == "deepgram"
    assert dg_res.transcript == "Deepgram nova transcript output."
    assert captured_requests[-1]["url"] == "https://api.deepgram.com/v1/listen"
    assert captured_requests[-1]["kwargs"]["headers"]["Authorization"] == "Token dg-test-key"


@pytest.mark.asyncio
async def test_unverified_needs_practice_session_blocks_achievements_streak_and_badge_mint() -> (
    None
):
    """Short or high-filler sessions are saved as needs_practice and CANNOT mint badges."""
    async with make_https_client() as client:
        ctx = await register_student_session(
            client,
            email="practice.gate@campus.edu",
            display_alias="Practice Gate",
        )

        # Submit a short, filler-heavy transcript (fails min_word_count, duration & clarity checks)
        sse_resp = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "topic": "Too short filler pitch",
                "transcript": "Um uh like basically actually um uh hello world.",
                "duration_seconds": 3.0,
            },
            headers=ctx["headers"],
        )
        assert sse_resp.status_code == 200
        final_ev = _extract_final_sse(sse_resp.text)
        session_id = str(final_ev["session_id"])

        assert final_ev["evidence_status"] == "needs_practice"
        assert final_ev["qualifies_for_passport"] is False
        assert final_ev["newly_earned_achievements"] == []
        failed_rules = {c["rule_id"] for c in final_ev["evidence_checks"] if not c["passed"]}
        assert {"min_word_count", "min_duration_seconds", "min_clarity_score"}.issubset(
            failed_rules
        )

        # Student streak stays 0 and 0 achievements are earned
        state = (await client.get("/api/v1/students/me/state")).json()
        assert state["streak_count"] == 0
        assert state["completed_sessions"] == 1

        achievements = (await client.get("/api/v1/students/me/achievements")).json()
        assert achievements["earned"] == []
        assert len(achievements["catalog"]) == 5
        assert all(item["earned"] is False for item in achievements["catalog"])

        # Attempting to mint a badge from the unverified session MUST fail with 422
        blocked_mint = await client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={"session_id": session_id},
            headers=ctx["headers"],
        )
        assert blocked_mint.status_code == 422
        assert "evidence verification" in blocked_mint.json()["detail"].lower()


@pytest.mark.asyncio
async def test_session_history_three_session_momentum_activity_log_and_tenant_isolation() -> None:
    """Verify saved history, 3-session achievement, activity log & strict cross-tenant isolation."""
    async with (
        make_https_client() as student_a_client,
        make_https_client() as student_b_client,
        make_https_client() as admin_a_client,
    ):
        col_a = await mongo_manager.create_college(
            college_id="col_p2_alpha",
            name="Phase 2 Alpha",
            slug="p2-alpha",
        )
        await mongo_manager.create_college(
            college_id="col_p2_beta",
            name="Phase 2 Beta",
            slug="p2-beta",
        )
        stu_a = await register_student_session(
            student_a_client,
            email="journey.a@alpha.edu",
            display_alias="Journey A",
            college_slug="p2-alpha",
        )
        stu_b = await register_student_session(
            student_b_client,
            email="journey.b@beta.edu",
            display_alias="Journey B",
            college_slug="p2-beta",
        )
        await seed_role_session(
            admin_a_client,
            role="college_admin",
            email="admin@alpha.edu",
            display_alias="Admin Alpha",
            college_id=col_a["college_id"],
        )

        # Join circle + complete 3 verified speaking runs -> unlocks 3-Session Momentum
        assert (
            await student_a_client.post(
                "/api/v1/students/me/circles",
                json={"circle_id": "fluency-debates", "action": "join"},
                headers=stu_a["headers"],
            )
        ).status_code == 200

        verified_pitch = (
            "First, structured communication solves stage anxiety because every student gets "
            "immediate clarity metrics on pace and phrasing. Second, thirty second rehearsals "
            "build real proof across campus chapters so hiring teams verify mastery safely."
        )
        session_ids_a: list[str] = []
        for idx in range(3):
            resp = await student_a_client.post(
                "/api/v1/speaker-booth/analyze-stream",
                json={
                    "topic": f"Verified pitch run #{idx + 1}",
                    "transcript": verified_pitch,
                    "duration_seconds": 16.0,
                },
                headers=stu_a["headers"],
            )
            assert resp.status_code == 200
            ev = _extract_final_sse(resp.text)
            assert ev["evidence_status"] == "verified"
            session_ids_a.append(str(ev["session_id"]))

        # Session history lists all 3 runs newest-first
        history_resp = await student_a_client.get("/api/v1/speaker-booth/sessions")
        assert history_resp.status_code == 200
        sessions = history_resp.json()["sessions"]
        assert len(sessions) == 3
        assert sessions[0]["session_id"] == session_ids_a[-1]

        # Achievements include 3-Session Momentum linked to 3 evidence sessions (no duplicates!)
        ach_resp = await student_a_client.get("/api/v1/students/me/achievements")
        assert ach_resp.status_code == 200
        earned_codes = {item["rule_code"]: item for item in ach_resp.json()["earned"]}
        assert "first_verified_pitch" in earned_codes
        assert "consistent_speaker_3" in earned_codes
        assert len(earned_codes["consistent_speaker_3"]["evidence_session_ids"]) == 3

        # Pause streak & mint passport -> verify immutable activity timeline records every step
        await student_a_client.post("/api/v1/students/me/streak/pause", headers=stu_a["headers"])
        await student_a_client.post(
            "/api/v1/students/me/passport/mint",
            headers=stu_a["headers"],
        )
        activities_resp = await student_a_client.get("/api/v1/students/me/activities")
        assert activities_resp.status_code == 200
        activity_types = {a["activity_type"] for a in activities_resp.json()["activities"]}
        assert {
            "circle_joined",
            "speaking_session_completed",
            "achievement_earned",
            "streak_paused",
            "passport_minted",
        }.issubset(activity_types)
        assert "private_demerit" not in activities_resp.text.lower()
        assert "private_email" not in activities_resp.text.lower()

        # Cross-student & cross-tenant isolation on /speaker-booth/sessions/{session_id}
        target_session_id = session_ids_a[0]
        assert (
            await student_a_client.get(f"/api/v1/speaker-booth/sessions/{target_session_id}")
        ).status_code == 200
        assert (
            await admin_a_client.get(f"/api/v1/speaker-booth/sessions/{target_session_id}")
        ).status_code == 200
        assert (
            await student_b_client.get(f"/api/v1/speaker-booth/sessions/{target_session_id}")
        ).status_code == 404

        # Student B's own history & achievements remain completely empty/isolated
        assert (await student_b_client.get("/api/v1/speaker-booth/sessions")).json()[
            "sessions"
        ] == []
        assert (await student_b_client.get("/api/v1/students/me/achievements")).json()[
            "earned"
        ] == []
        assert stu_b["student_id"] != stu_a["student_id"]
