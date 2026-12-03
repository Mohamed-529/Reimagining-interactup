"""20-concurrent authenticated SSE streaming latency benchmark (P95 TTFB < 250ms)."""

from __future__ import annotations

import asyncio
import json
import math
import secrets
import statistics
import time
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.core.auth import hash_session_token
from app.core.config import get_settings
from app.db.mongodb import DEFAULT_INDEPENDENT_COLLEGE_ID, mongo_manager
from app.main import app


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    idx = math.ceil((pct / 100.0) * len(sorted_values)) - 1
    bounded = max(0, min(len(sorted_values) - 1, idx))
    return sorted_values[bounded]


async def _seed_worker_session(worker_index: int) -> tuple[str, str]:
    settings = get_settings()
    user_id = f"usr_bench_{worker_index:02d}"
    student_id = f"stu_bench_{worker_index:02d}"
    email = f"bench{worker_index:02d}@campus.edu"
    alias = f"Builder {worker_index}"

    bench_hash = "$".join(["", "argon2id", "v=19", "m=65536,t=3,p=4", "bench", "bench"])
    await mongo_manager.create_user(
        user_id=user_id,
        email=email,
        display_alias=alias,
        password_hash=bench_hash,
        role="student",
        college_id=DEFAULT_INDEPENDENT_COLLEGE_ID,
        student_id=student_id,
    )
    await mongo_manager.create_student_profile(
        student_id=student_id,
        display_alias=alias,
        private_email=email,
        college_id=DEFAULT_INDEPENDENT_COLLEGE_ID,
    )
    raw_sess = secrets.token_urlsafe(32)
    raw_csrf = secrets.token_urlsafe(32)
    await mongo_manager.create_auth_session(
        session_id=f"sess_bench_{worker_index:02d}",
        token_hash=hash_session_token(raw_sess, settings),
        csrf_token_hash=hash_session_token(raw_csrf, settings),
        user_id=user_id,
        role="student",
        college_id=DEFAULT_INDEPENDENT_COLLEGE_ID,
        student_id=student_id,
        expires_at=datetime.now(UTC) + timedelta(hours=1),
    )
    return raw_sess, raw_csrf


async def _run_single_asgi_sse_request(
    worker_index: int,
    raw_sess: str,
    raw_csrf: str,
) -> tuple[float, list[float], float, int]:
    """Stream a single authenticated SSE request through FastAPI ASGI with per-chunk timing."""
    settings = get_settings()
    body_bytes = json.dumps(
        {
            "topic": "Pitch a zero-slop speaking trainer in 30 seconds",
            "transcript": (
                "Um every student basically needs a safe podium to practice live speaking under "
                "real clocks. InteractUp measures cadence and filler words in real time and mints "
                "cryptographic ES256 credentials that recruiters verify instantly without seeing "
                "private coaching slip ups."
            ),
            "duration_seconds": 18.0,
        }
    ).encode("utf-8")

    cookie_hdr = (
        f"{settings.session_cookie_name}={raw_sess}; {settings.csrf_cookie_name}={raw_csrf}"
    ).encode("latin-1")

    scope: dict[str, Any] = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "https",
        "path": "/api/v1/speaker-booth/analyze-stream",
        "raw_path": b"/api/v1/speaker-booth/analyze-stream",
        "query_string": b"",
        "headers": [
            (b"content-type", b"application/json"),
            (b"accept", b"text/event-stream"),
            (b"origin", b"http://localhost:5173"),
            (b"x-csrf-token", raw_csrf.encode("latin-1")),
            (b"cookie", cookie_hdr),
            (b"content-length", str(len(body_bytes)).encode("ascii")),
        ],
        "client": (f"10.0.1.{worker_index + 1}", 50000 + worker_index),
        "server": ("testserver", 443),
    }

    body_sent = False
    response_done = asyncio.Event()

    async def receive() -> dict[str, Any]:
        nonlocal body_sent
        if not body_sent:
            body_sent = True
            return {"type": "http.request", "body": body_bytes, "more_body": False}
        await response_done.wait()
        return {"type": "http.disconnect"}

    started = time.perf_counter()
    status_code = 0
    content_type = ""
    first_byte_ms: float | None = None
    frame_timestamps: list[float] = []
    buffer = ""
    event_count = 0

    async def send(message: dict[str, Any]) -> None:
        nonlocal status_code, content_type, first_byte_ms, buffer, event_count
        msg_type = message["type"]
        if msg_type == "http.response.start":
            status_code = int(message["status"])
            for key, val in message.get("headers", []):
                if key.lower() == b"content-type":
                    content_type = val.decode("latin-1")
        elif msg_type == "http.response.body":
            raw_bytes: bytes = message.get("body", b"")
            if raw_bytes:
                now_ms = (time.perf_counter() - started) * 1000.0
                if first_byte_ms is None:
                    first_byte_ms = now_ms
                buffer += raw_bytes.decode("utf-8")
                while "\n\n" in buffer:
                    frame, buffer = buffer.split("\n\n", maxsplit=1)
                    if "data:" in frame:
                        event_count += 1
                        frame_timestamps.append((time.perf_counter() - started) * 1000.0)
            if not message.get("more_body", False):
                response_done.set()

    await app(scope, receive, send)
    total_ms = round((time.perf_counter() - started) * 1000.0, 2)

    assert status_code == 200
    assert content_type.startswith("text/event-stream")
    assert first_byte_ms is not None
    assert event_count == 3

    inter_chunk_deltas = [
        round(frame_timestamps[i] - frame_timestamps[i - 1], 2)
        for i in range(1, len(frame_timestamps))
    ]
    return round(first_byte_ms, 2), inter_chunk_deltas, total_ms, event_count


@pytest.mark.asyncio
async def test_sse_20_concurrent_requests_p95_ttfb_under_250ms() -> None:
    """Benchmark 20 concurrent authenticated SSE streams and assert P95 TTFB < 250ms."""
    worker_sessions = await asyncio.gather(*(_seed_worker_session(i) for i in range(20)))
    results = await asyncio.gather(
        *(
            _run_single_asgi_sse_request(i, sess, csrf)
            for i, (sess, csrf) in enumerate(worker_sessions)
        )
    )

    ttfbs = sorted(item[0] for item in results)
    inter_chunks = sorted(delta for item in results for delta in item[1])
    totals = sorted(item[2] for item in results)
    total_events = sum(item[3] for item in results)

    min_ttfb = round(ttfbs[0], 2)
    p50_ttfb = round(statistics.median(ttfbs), 2)
    p95_ttfb = round(_percentile(ttfbs, 95.0), 2)
    max_ttfb = round(ttfbs[-1], 2)

    p50_inter = round(statistics.median(inter_chunks), 2)
    p95_inter = round(_percentile(inter_chunks, 95.0), 2)
    max_inter = round(inter_chunks[-1], 2)
    p95_total = round(_percentile(totals, 95.0), 2)

    print(
        f"\n[SSE_BENCHMARK_20_CONCURRENT_ASGI] "
        f"streams=20 total_events={total_events} "
        f"ttfb_ms(min={min_ttfb}, p50={p50_ttfb}, p95={p95_ttfb}, max={max_ttfb}) "
        f"inter_chunk_ms(p50={p50_inter}, p95={p95_inter}, max={max_inter}) "
        f"total_stream_p95_ms={p95_total}"
    )

    assert total_events == 60
    assert p95_ttfb < 250.0, f"P95 TTFB exceeded 250ms SLA: {p95_ttfb}ms"
    assert p95_inter < 250.0, f"P95 inter-chunk latency exceeded 250ms SLA: {p95_inter}ms"
