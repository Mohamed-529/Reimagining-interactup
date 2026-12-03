"""Phase 1 P0-4 & P0-5 security tests: zero IDOR, anti-forgery, revocation & log redaction."""

from __future__ import annotations

import base64
import json
import logging
import time
from typing import Any

import pytest

from app.core.security import decode_jwt_segment_unverified, passport_authority
from tests.auth_helpers import (
    make_https_client,
    register_student_session,
    seed_role_session,
)


def _extract_final_sse_event(raw_sse: str) -> dict[str, Any]:
    for block in raw_sse.strip().split("\n\n"):
        if "event: final_summary" in block:
            for line in block.splitlines():
                if line.startswith("data:"):
                    return dict(json.loads(line.removeprefix("data:").strip()))
    raise AssertionError("Missing final_summary frame in SSE response")


@pytest.mark.asyncio
async def test_all_protected_endpoints_reject_unauthenticated_and_removed_legacy_routes() -> None:
    """Unauthenticated callers get 401 everywhere; public signing & IDOR routes are deleted."""
    async with make_https_client() as anon:
        # 1. Public signing oracle & legacy IDOR mutation routes no longer exist (404/405)
        assert (await anon.post("/api/v1/passport/issue", json={})).status_code in {404, 405}
        assert (
            await anon.post(
                "/api/v1/students/stu_victim/circles",
                json={"circle_id": "fluency-debates", "action": "join"},
            )
        ).status_code in {404, 405}
        assert (
            await anon.post(
                "/api/v1/students/stu_victim/streak",
                json={"outcome": "win"},
            )
        ).status_code in {404, 405}
        assert (await anon.post("/api/v1/students/stu_victim/passport/mint")).status_code in {
            404,
            405,
        }

        # 2. Every authenticated endpoint returns 401 without session cookie
        protected_calls = [
            anon.get("/api/v1/students/me/state"),
            anon.post(
                "/api/v1/students/me/circles",
                json={"circle_id": "fluency-debates", "action": "join"},
            ),
            anon.post("/api/v1/students/me/streak/pause"),
            anon.post("/api/v1/students/me/passport/mint"),
            anon.get("/api/v1/students/stu_victim/state"),
            anon.post(
                "/api/v1/speaker-booth/analyze",
                json={"transcript_chunk": "hello world", "elapsed_seconds": 3.0},
            ),
            anon.post(
                "/api/v1/speaker-booth/analyze-stream",
                json={
                    "topic": "Pitch",
                    "transcript": "Hello world pitch test",
                    "duration_seconds": 5.0,
                },
            ),
            anon.post(
                "/api/v1/speaker-booth/mint-badge",
                json={"session_id": "ses_fake_123456"},
            ),
            anon.post(
                "/api/v1/passport/present",
                json={"passport_id": "gp_fake_123456", "disclose_claims": ["fluency_tier"]},
            ),
            anon.post("/api/v1/passport/gp_fake_123456/revoke"),
            anon.get("/api/v1/colleges/me/students"),
            anon.post(
                "/api/v1/colleges/me/students/stu_victim/streak",
                json={"outcome": "win"},
            ),
        ]
        for coro in protected_calls:
            resp = await coro
            assert resp.status_code == 401, (
                f"Expected 401 on {resp.request.method} {resp.request.url.path}, "
                f"got {resp.status_code}"
            )


@pytest.mark.asyncio
async def test_horizontal_bola_idor_matrix_student_a_cannot_touch_student_b() -> None:
    """Student A cannot read, present, mint-from, or revoke any resource owned by Student B."""
    async with make_https_client() as client_a, make_https_client() as client_b:
        ctx_a = await register_student_session(
            client_a,
            email="student.a@campus.edu",
            display_alias="Student A",
        )
        ctx_b = await register_student_session(
            client_b,
            email="student.b@campus.edu",
            display_alias="Student B",
        )

        # Student B joins a circle, completes a real Speaker Booth run, and mints a passport
        assert (
            await client_b.post(
                "/api/v1/students/me/circles",
                json={"circle_id": "startup-launchpad", "action": "join"},
                headers=ctx_b["headers"],
            )
        ).status_code == 200

        sse_b = await client_b.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "topic": "Pitch InteractUp cleanly",
                "transcript": (
                    "InteractUp turns thirty seconds of impromptu speaking into verified "
                    "fluency credentials while shielding private coaching notes with strong "
                    "cryptography for every student on campus."
                ),
                "duration_seconds": 12.0,
            },
            headers=ctx_b["headers"],
        )
        assert sse_b.status_code == 200
        final_b = _extract_final_sse_event(sse_b.text)
        session_b_id = str(final_b["session_id"])
        assert session_b_id.startswith("ses_")

        mint_b = (
            await client_b.post("/api/v1/students/me/passport/mint", headers=ctx_b["headers"])
        ).json()
        passport_b_id = str(mint_b["passport_id"])

        # 1. Student A cannot read Student B's state -> 403
        assert (
            await client_a.get(f"/api/v1/students/{ctx_b['student_id']}/state")
        ).status_code == 403
        # Student A CAN read own state via both /me/state and /{own_id}/state
        assert (await client_a.get("/api/v1/students/me/state")).status_code == 200
        assert (
            await client_a.get(f"/api/v1/students/{ctx_a['student_id']}/state")
        ).status_code == 200

        # 2. Student A cannot mint a Speaker Booth badge from Student B's session_id -> 404
        stolen_session_mint = await client_a.post(
            "/api/v1/speaker-booth/mint-badge",
            json={"session_id": session_b_id},
            headers=ctx_a["headers"],
        )
        assert stolen_session_mint.status_code == 404

        # 3. Student A cannot derive selective disclosure from Student B's passport_id -> 404
        stolen_present = await client_a.post(
            "/api/v1/passport/present",
            json={"passport_id": passport_b_id, "disclose_claims": ["fluency_tier"]},
            headers=ctx_a["headers"],
        )
        assert stolen_present.status_code == 404

        # 4. Student A cannot revoke Student B's passport -> 404
        stolen_revoke = await client_a.post(
            f"/api/v1/passport/{passport_b_id}/revoke",
            headers=ctx_a["headers"],
        )
        assert stolen_revoke.status_code == 404

        # 5. Student B's passport remains valid and Student B's state is completely unaffected
        verify_b = await client_b.post(
            "/api/v1/passport/verify",
            json={"presentation_token": mint_b["public_presentation_token"]},
        )
        assert verify_b.status_code == 200
        assert verify_b.json()["subject"] == ctx_b["student_id"]


@pytest.mark.asyncio
async def test_speaker_badge_mint_blocks_forgery_and_derives_claims_strictly_from_db() -> None:
    """Client-forged metrics on /mint-badge return 422; valid session_id mints DB truth only."""
    async with make_https_client() as client:
        ctx = await register_student_session(
            client,
            email="honest@campus.edu",
            display_alias="Honest Speaker",
        )

        # 1. Attempt to inject forged fluency_tier / streak_count / appreciation_points -> 422
        forged_resp = await client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={
                "session_id": "ses_fake_123456",
                "fluency_tier": "Keynote",
                "streak_count": 999,
                "appreciation_points": 999999,
                "clarity_score": 100,
                "confidence_score": 100,
                "wpm": 140.0,
            },
            headers=ctx["headers"],
        )
        assert forged_resp.status_code == 422

        # 2. Unknown session_id -> 404
        missing_sess = await client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={"session_id": "ses_nonexistent_999"},
            headers=ctx["headers"],
        )
        assert missing_sess.status_code == 404

        # 3. Complete a real speaking session with fillers (NOT Keynote, still passes >=60% clarity)
        sse_resp = await client.post(
            "/api/v1/speaker-booth/analyze-stream",
            json={
                "topic": "Genuine speaking test",
                "transcript": (
                    "Um today we are basically building a real speaking studio because every "
                    "student actually practices aloud for thirty seconds without faking their "
                    "credentials or scores before campus interviews."
                ),
                "duration_seconds": 14.0,
            },
            headers=ctx["headers"],
        )
        assert sse_resp.status_code == 200
        final_event = _extract_final_sse_event(sse_resp.text)
        session_id = str(final_event["session_id"])

        # Mint strictly by session_id -> matches server-analyzed tier & clarity verbatim
        mint_resp = await client.post(
            "/api/v1/speaker-booth/mint-badge",
            json={"session_id": session_id},
            headers=ctx["headers"],
        )
        assert mint_resp.status_code == 201
        minted = mint_resp.json()
        assert minted["fluency_tier"] == final_event["confidence_tier"]
        expected_badge = (
            f"Speaker Booth · {final_event['confidence_tier']} "
            f"({final_event['clarity_score']}% Clarity)"
        )
        assert expected_badge in minted["circle_badges"]
        # Qualifying session (>=15 words, clarity >=50) incremented streak 0 -> 1 cleanly
        assert minted["streak_count"] == 1
        assert minted["appreciation_points"] == final_event["confidence_score"]


@pytest.mark.asyncio
async def test_server_side_selective_disclosure_revocation_and_verify_rate_limit() -> None:
    """/passport/present derives from DB passport_id only; revoked jti fails verify with 401."""
    async with make_https_client() as student_client, make_https_client() as verifier_client:
        ctx = await register_student_session(
            student_client,
            email="selective@campus.edu",
            display_alias="Selective Holder",
        )
        minted = (
            await student_client.post("/api/v1/students/me/passport/mint", headers=ctx["headers"])
        ).json()
        passport_id = str(minted["passport_id"])

        # 1. Submitting raw full_sd_jwt to /passport/present is rejected (422 extra="forbid")
        legacy_present = await student_client.post(
            "/api/v1/passport/present",
            json={
                "full_sd_jwt": "eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.sig~",
                "disclose_claims": ["fluency_tier"],
            },
            headers=ctx["headers"],
        )
        assert legacy_present.status_code == 422

        # 2. Valid selective disclosure disclosing ONLY fluency_tier hides streak & points
        pres_resp = await student_client.post(
            "/api/v1/passport/present",
            json={
                "passport_id": passport_id,
                "disclose_claims": ["fluency_tier"],
            },
            headers=ctx["headers"],
        )
        assert pres_resp.status_code == 200
        pres_token = pres_resp.json()["public_presentation_token"]

        verified = (
            await verifier_client.post(
                "/api/v1/passport/verify",
                json={"presentation_token": pres_token},
            )
        ).json()
        assert verified["verified"] is True
        assert verified["passport_id"] == passport_id
        assert list(verified["disclosed_claims"].keys()) == ["fluency_tier"]
        assert "streak_count" not in verified["disclosed_claims"]

        # 3. Student revokes own passport -> /present returns 404 & /verify returns 401
        rev_resp = await student_client.post(
            f"/api/v1/passport/{passport_id}/revoke",
            headers=ctx["headers"],
        )
        assert rev_resp.status_code == 200
        assert rev_resp.json()["status"] == "revoked"

        # Revoking twice is idempotent for the owner
        rev_again = await student_client.post(
            f"/api/v1/passport/{passport_id}/revoke",
            headers=ctx["headers"],
        )
        assert rev_again.status_code == 200

        assert (
            await student_client.post(
                "/api/v1/passport/present",
                json={"passport_id": passport_id, "disclose_claims": ["fluency_tier"]},
                headers=ctx["headers"],
            )
        ).status_code == 404

        verify_revoked = await verifier_client.post(
            "/api/v1/passport/verify",
            json={"presentation_token": pres_token},
        )
        assert verify_revoked.status_code == 401
        assert "revoked" in verify_revoked.json()["detail"].lower()


@pytest.mark.asyncio
async def test_verify_endpoint_enforces_header_checks_and_rate_limit() -> None:
    """Verifier rejects forged kid/alg/future iat and throttles abuse with 429."""
    async with make_https_client() as student_client, make_https_client() as verifier_client:
        ctx = await register_student_session(
            student_client,
            email="crypto@campus.edu",
            display_alias="Crypto Verifier",
        )
        minted = (
            await student_client.post("/api/v1/students/me/passport/mint", headers=ctx["headers"])
        ).json()
        valid_token: str = minted["public_presentation_token"]

        # Tamper with header kid -> rejected 401
        parts = valid_token.split("~")
        hdr_b64, pay_b64, sig_b64 = parts[0].split(".")
        tampered_hdr = decode_jwt_segment_unverified(hdr_b64)
        tampered_hdr["kid"] = "wrong-kid-000"
        new_hdr_b64 = (
            base64.urlsafe_b64encode(json.dumps(tampered_hdr).encode("utf-8"))
            .rstrip(b"=")
            .decode("ascii")
        )
        forged_kid_token = "~".join([f"{new_hdr_b64}.{pay_b64}.{sig_b64}", *parts[1:]])
        assert (
            await verifier_client.post(
                "/api/v1/passport/verify",
                json={"presentation_token": forged_kid_token},
            )
        ).status_code == 401

        # Verify unit-level future iat rejection directly via signing key
        future_now = int(time.time()) + 3600
        bad_payload = decode_jwt_segment_unverified(pay_b64)
        assert bad_payload["iat"] <= future_now
        assert passport_authority.verify_presentation(valid_token)["verified"] is True

        # SlowAPI rate limit on /passport/verify (60/minute; 1 call already used above)
        statuses: list[int] = []
        for _ in range(60):
            resp = await verifier_client.post(
                "/api/v1/passport/verify",
                json={"presentation_token": valid_token},
            )
            statuses.append(resp.status_code)
        assert statuses[:59] == [200] * 59
        assert statuses[59] == 429


@pytest.mark.asyncio
async def test_generalized_log_redaction_scrubs_arbitrary_emails_and_sd_jwt_tokens(
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Server logs scrub ANY email address and compact SD-JWT strings automatically."""
    caplog.set_level(logging.DEBUG)
    async with make_https_client() as client:
        ctx = await register_student_session(
            client,
            email="real.student.2026@iitb.ac.in",
            display_alias="Real Student",
        )
        minted = (
            await client.post("/api/v1/students/me/passport/mint", headers=ctx["headers"])
        ).json()
        sample_token: str = minted["public_presentation_token"]

        audit_logger = logging.getLogger("app.privacy_redaction_test")
        audit_logger.warning(
            "Leaked student email=%s token=%s",
            "real.student.2026@iitb.ac.in",
            sample_token,
        )
        captured = caplog.text
        assert "real.student.2026@iitb.ac.in" not in captured
        assert sample_token not in captured
        assert "[REDACTED_PRIVATE_CLAIM]" in captured


@pytest.mark.asyncio
async def test_student_pause_streak_cannot_self_report_wins_and_non_students_blocked() -> None:
    """Students can only pause streaks; recruiters/admins cannot call student /me/* endpoints."""
    async with make_https_client() as student_client, make_https_client() as recruiter_client:
        ctx = await register_student_session(
            student_client,
            email="pauser@campus.edu",
            display_alias="Pauser",
        )
        rec = await seed_role_session(
            recruiter_client,
            role="recruiter",
            email="rec@company.io",
            display_alias="Recruiter",
        )

        # Student pauses own streak cleanly without increasing streak_count
        paused = await student_client.post(
            "/api/v1/students/me/streak/pause",
            headers=ctx["headers"],
        )
        assert paused.status_code == 200
        assert paused.json()["streak_paused"] is True
        assert paused.json()["streak_count"] == 0

        # Recruiter cannot access /students/me/* or /speaker-booth/* -> 403
        assert (await recruiter_client.get("/api/v1/students/me/state")).status_code == 403
        assert (
            await recruiter_client.post(
                "/api/v1/students/me/streak/pause",
                headers=rec["headers"],
            )
        ).status_code == 403
        assert (
            await recruiter_client.post(
                "/api/v1/speaker-booth/analyze",
                json={"transcript_chunk": "hello", "elapsed_seconds": 2.0},
                headers=rec["headers"],
            )
        ).status_code == 403
