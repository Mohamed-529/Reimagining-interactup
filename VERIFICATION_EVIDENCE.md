> Historical audit. See the [current public release review](docs/RELEASE.md) for the redesigned product.

# InteractUp Nexus 3D — Code-Level Verification & Security Audit Evidence

**Audit Timestamp:** `2026-12-02T16:09+05:30`  
**Environment:** Windows (64-bit), Python `3.12.10`, Node `v24.14.0`, FastAPI `0.165.0`, Motor `3.7.1` (`pymongo 4.20.2`), `sd-jwt 0.10.4`, `jwcrypto 1.6.2`, `slowapi 0.1.10`, Playwright `1.65.2`, `@axe-core/playwright 4.14.1` (Chromium headless).

---

## Executive Audit Summary (Real Issues Found & Remediated)

Before collecting final pass outputs, this audit surfaced **three real engineering defects** in the Day 1–7 build and fixed each one at the root cause:

1. **Persistence Gap (Remediated):** Circle joins (`OrbitalCircleGraph`) and Pause-on-Loss streak state (`RecruiterVerifierPortal`) originally lived only in React `useState` (`App.tsx`). We moved canonical state into `MongoManager` (`student_profiles`, `speaker_sessions`, `growth_passports` collections in `backend/app/db/mongodb.py`), added REST persistence routes in `backend/app/api/routes/students.py`, and proved state survives full browser `page.reload()` in Playwright.
2. **Third-Party Debug Log Privacy Leak & Frontend Private-Field Exposure (Remediated):** Running `pytest caplog` at `DEBUG` level caught the third-party `sd_jwt` library (`sd_jwt.holder._select_disclosures_dict`) printing plaintext `private_demerit_notes` and `private_email` to its child logger, and our audit found `RecruiterVerifierPortal` previously sent demo private demerits from the browser to `/api/v1/passport/issue`. We:
   - Installed a process-wide `logging.setLogRecordFactory` redactor + clamped `sd_jwt` loggers to `WARNING` (`backend/app/core/security.py:274-312`).
   - Added a sanitizing `RequestValidationError` handler stripping `private_*` keys/inputs from `422` responses (`backend/app/main.py:43-98`).
   - Switched browser passport minting to `POST /api/v1/students/{student_id}/passport/mint` and `POST /api/v1/speaker-booth/mint-badge`, returning `PublicPassportMintResponse` (storing `full_sd_jwt` strictly server-side so zero private fields or names ever cross the wire to/from the browser).
3. **Browser Frame Budget & Long-Task Bottleneck (Remediated):** Initial Playwright profiling measured `median_ms=33.3ms (30.0 FPS)` with `3` Long Tasks (`max=150ms`) caused by ~1,320 per-character Framer Motion scroll subscriptions in `SplitScrollStory.tsx`, un-gated offscreen 2D/3D `requestAnimationFrame` loops, and inline `Line2` shader rebuilds in `OrbitalCircleGraph.tsx`. Replacing those with 4 `useMotionValueEvent` word updaters, `IntersectionObserver` offscreen RAF gating, and memoized Three.js geometries reduced median frame time to **`16.7ms` (`59.9 FPS`)** with **`0` Long Tasks `> 50ms`**.

---

## Claim 1: End-to-End Student-to-Company Persistence (FastAPI + MongoDB Store)

### Code-Level Evidence
- **Persistence Layer (`backend/app/db/mongodb.py`):**
  - `MongoManager` (`mongodb.py:84`) manages 3 collections: `student_profiles` (unique index on `student_id`), `speaker_sessions` (index on `student_id`), and `growth_passports` (unique index on `passport_id`).
  - `compute_rank_tier` (`mongodb.py:44`): `Warmup` (`<14d`), `Fluent` (`14–29d`), `Keynote` (`30–59d`), `Sovereign` (`>=60d`).
  - `record_streak_outcome`: `outcome="win"` increments `streak_count += 1`, clears `streak_paused = False`, awards `+35` `appreciation_points`, and recalculates `rank_tier`. `outcome="loss"` sets `streak_paused = True` while preserving `streak_count` and `rank_tier` verbatim.
  - `strip_private_fields` (`mongodb.py:79`) enforces a strict public projection excluding `private_demerit_points`, `private_demerit_notes`, and `private_email`.
- **Persisted Journey API (`backend/app/api/routes/students.py` & `speaker_booth.py`):**
  - `GET /api/v1/students/{student_id}/state` (`students.py:35`)
  - `POST /api/v1/students/{student_id}/circles` (`students.py:44`)
  - `POST /api/v1/students/{student_id}/streak` (`students.py:58`)
  - `POST /api/v1/speaker-booth/analyze-stream` (`speaker_booth.py:147`) — persists completed sessions to `speaker_sessions` and updates student fluency/points.
  - `POST /api/v1/students/{student_id}/passport/mint` (`students.py:76`) — reads persisted student vault + server-side private fields, mints ES256 SD-JWT, persists `full_sd_jwt` in `growth_passports`, sets `HttpOnly` cookie, and returns `PublicPassportMintResponse`.
- **Frontend Wiring (`frontend/src/App.tsx` & `frontend/src/lib/api.ts`):**
  - Hydrates student state on load via `fetchStudentState`, persists circle joins via `updateStudentCircle`, persists Win/Pause-on-Loss via `recordStreakOutcome` (queued sequentially via `mutationQueueRef`), and mints from persisted backend state via `mintStudentPassport`.

### Transparency Note on MongoDB Runtime in Local Audit
- Native `mongod` was not installed on this Windows host and Docker Desktop daemon was inactive during this run (`MONGODB_URI=""`).
- Consequently, live HTTP/Playwright runs exercised `MongoManager`'s contract-identical `in-memory-fallback` backend (`GET /api/v1/health` reports `"storage_backend": "in-memory-fallback"`), while `test_motor_database_collection_contract` (`backend/tests/test_streak_persistence.py`) explicitly verified `MongoManager`'s Motor code paths (`update_one`, `find_one`, `insert_one`, `storage_backend == "mongodb-motor"`) across all 3 collections against an async Motor database double. Setting `MONGODB_URI` in Render/Atlas activates live Motor `AsyncIOMotorClient` persistence with zero code changes.

### Runtime Test Evidence (`backend/tests/test_streak_persistence.py` & `e2e/tests/performance-a11y.spec.ts`)
- `test_pause_on_loss_streak_edge_cases`: **PASSED** (`42 -> win -> 43 -> loss -> paused 43 (Keynote) -> loss -> paused 43 -> win -> resumed 44`, verified on reload via `GET /state`).
- `test_pause_on_loss_preserves_sovereign_rank_boundary`: **PASSED** (`59 -> win -> 60 Sovereign -> loss -> paused 60 Sovereign`).
- `test_full_student_to_company_persisted_journey`: **PASSED** (`Join Startup Launchpad -> Speaker Booth SSE persisted -> Win/Loss/Win -> Mint ES256 SD-JWT -> stored in growth_passports -> Company verifies streak=44, fluency=Keynote, Startup Launchpad badge`).
- `test_motor_database_collection_contract`: **PASSED** (verified Motor async collection ops across `student_profiles`, `speaker_sessions`, `growth_passports`).
- `test_speaker_booth_earned_badge_persists_across_streak_updates_and_remints`: **PASSED** (verified earned `Speaker Booth · Articulate (64% Clarity)` badge persists inside `student_profiles.earned_badges` and remains disclosed alongside joined circles after subsequent Win/Pause-on-Loss streak updates and passport re-mints).
- Playwright `verifies full persisted Student-to-Company journey across page reload with zero network demerit leakage`: **PASSED (`6.6s`)** — verified `44 days` streak and `2 / 5 Circles Joined` persisted across `await page.reload()` directly from FastAPI before recruiter ES256 verification.

---

## Claim 2: Zero-Byte Private Demerit Leakage (Negative Security & Log Audit)

### Audit Coverage
1. **Recruiter Verification API Responses (`POST /api/v1/passport/verify`):**
   - `GrowthPassportAuthority.verify_presentation` (`backend/app/core/security.py:72`) validates ES256 signatures before inspecting payload claims, rejects any token presenting private vault fields (`401`), and returns only `ALLOWED_PUBLIC_DISCLOSABLE_CLAIMS`.
2. **Decoded JWT Headers, Payloads & Disclosures:**
   - Verified in `test_public_growth_passport_reveals_fluency_and_streak_while_hiding_demerits` (`backend/tests/test_sd_jwt_privacy.py`): raw JWT payload contains `_sd_alg == "sha-256"` and opaque salted digests (including RFC decoy digests); every base64url disclosure attached after `~` belongs strictly to the public allowlist; zero occurrences of `private_demerit_points`, `private_demerit_notes`, `private_email`, or plaintext secret strings appear in the raw token or decoded segments.
3. **Server Exception, Validation & Application Logs (`pytest caplog`):**
   - `install_privacy_log_filters` (`backend/app/core/security.py:285`) wraps `logging.setLogRecordFactory` globally and clamps third-party `sd_jwt*` loggers to `WARNING`, redacting all private claim patterns across `app`, `fastapi`, `uvicorn`, and third-party libraries.
   - `sanitized_validation_exception_handler` (`backend/app/main.py:80`) strips raw inputs and `private_*` field names from `422` responses.
   - `test_negative_security_zero_demerit_leakage_in_logs_errors_and_frontend_responses` (`backend/tests/test_sd_jwt_privacy.py`) verified **0 occurrences** of `private_demerit_points`, `private_demerit_notes`, `private_email`, `confidential coaching note`, and `internal mentor flag` across all 10 audited API responses (including intentional `422` and `401` errors) AND across full `DEBUG`-level `caplog.text` (including an explicit simulated trace log containing private claims).
4. **Browser Network Responses (Playwright `page.on('response')`):**
   - `e2e/tests/performance-a11y.spec.ts` intercepted every `/api/v1/*` HTTP response body (`>= 6` live responses across state hydration, circle join, SSE stream, streak updates, passport mint, and recruiter verification) and confirmed **0 bytes** of private demerits or private PII appeared in any response.

---

## Claim 3: SSE Latency (`<250ms`) & 20-Concurrent Stream Benchmark

### Benchmark Method (`backend/tests/test_sse_latency.py`)
- Dispatches **20 concurrent `POST /api/v1/speaker-booth/analyze-stream` streams** (`asyncio.gather`) across 20 distinct student client IPs directly through the full FastAPI ASGI middleware stack (with **SlowAPI rate limiting active**), receiving 60 total SSE frames (`20 × 3` progressive frames).
- Also verified over live ephemeral TCP `uvicorn` loopback (`127.0.0.1`) during initial audit (`P95 TTFB = 127.64ms`, `P95 inter-chunk = 17.26ms`).

### Real Measured Output (Final Pre-Commit `pytest -v -s`)
```text
[SSE_BENCHMARK_20_CONCURRENT_ASGI] streams=20 total_events=60 ttfb_ms(min=202.78, p50=214.47, p95=217.28, max=217.5) inter_chunk_ms(p50=16.62, p95=23.67, max=24.18) total_stream_p95_ms=274.83
```

| Metric (20 Concurrent Streams, SlowAPI Active) | Measured Value | Target SLA | Status |
| --- | --- | --- | --- |
| Total SSE Events Delivered | `60 / 60` (`20 × 3`) | `60` | **PASS** |
| Min TTFB | `202.78 ms` | — | **PASS** |
| Median (P50) TTFB | `214.47 ms` | `< 250 ms` | **PASS** |
| **P95 TTFB** | **`217.28 ms`** | **`< 250 ms`** | **PASS** |
| Max TTFB | `217.50 ms` | — | **PASS** |
| P50 Inter-Chunk Latency | `16.62 ms` | `< 250 ms` | **PASS** |
| P95 Inter-Chunk Latency | `23.67 ms` | `< 250 ms` | **PASS** |
| Live TCP Loopback P95 TTFB (earlier isolated run) | `127.64 ms` | `< 250 ms` | **PASS** |

---

## Claim 4: Real 60 FPS Profiling & Full WCAG 2.1 AA Audit (Playwright)

### Browser Profiling Method (`e2e/tests/performance-a11y.spec.ts`)
- Registers `PerformanceObserver({ type: 'longtask', buffered: true })` via `page.addInitScript`.
- Awaits `networkidle` and `document.fonts.ready` to separate initial page load/font-swap from runtime interaction.
- Collects `90` consecutive `requestAnimationFrame` deltas while executing scroll sweeps across the page (`top: 700 -> 1500 -> 2400`) and clicking orbital circle tabs (`Startup Launchpad`, `Mind Nutrients`).

### Real Measured Frame Profiling Output (Verbatim from `playwright test`)
```text
[BROWSER_FPS_PROFILE] frames=90 median_ms=16.7 p95_ms=33.4 max_ms=216.7 est_fps=59.9 long_tasks_over_50ms=0 max_long_task_ms=0
```

| Browser Profiling Metric | Before Optimization | After Optimization | Target | Status |
| --- | --- | --- | --- | --- |
| Sampled Frames | `90` | `90` | `>= 60` | **PASS** |
| **Median Frame Time** | `33.3 ms` | **`16.7 ms`** | **`<= 16.7 ms`** | **PASS** |
| **Estimated FPS** | `30.0 FPS` | **`59.9 FPS`** | **`~60 FPS`** | **PASS** |
| P95 Frame Time | `66.7 ms` | `33.4 ms` | — | **IMPROVED 2×** |
| **Long Tasks (`> 50ms`)** | `3` (`max 150ms`) | **`0` (`max 0ms`)** | **`0`** | **PASS** |

### WCAG 2.1 AA Axe-Core Audit Matrix
- Audited tags: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`.
- **0 violations** verified across:
  - Initial page load + zero console/page errors (`accessibility.spec.ts:5`)
  - `prefers-reduced-motion: reduce` mode (`accessibility.spec.ts:101`)
  - All 4 audience tabs settled (`Students`, `Colleges`, `Companies`, `Communities`) (`performance-a11y.spec.ts:206`)
  - Interactive 2D accessible orbital map (`speaker-booth.spec.ts:5`)
  - Live Speaker Booth SSE + minted SD-JWT state (`speaker-booth.spec.ts:57`)
  - Verified Recruiter Portal state (`recruiter-verifier.spec.ts:5`)
  - Open Judge Inspector Drawer (`recruiter-verifier.spec.ts:64`, `performance-a11y.spec.ts:206`)

---

## Claim 5: Complete Command Verification Ledger

### 1. Backend Pytest, Ruff Lint & Ruff Format
```text
Command: cd backend; .\.venv\Scripts\pytest.exe -v -s && .\.venv\Scripts\ruff.exe check app tests && .\.venv\Scripts\ruff.exe format --check app tests

collected 19 items
tests\test_sd_jwt_privacy.py ........
tests\test_speaker_sse.py .....
tests\test_sse_latency.py .
tests\test_streak_persistence.py .....

19 passed in 1.65s (0 warnings)
All checks passed!
21 files already formatted
```

### 2. Frontend Strict TypeScript, ESLint & Vite Production Build
```text
Command: npm --prefix frontend run typecheck && npm --prefix frontend run lint && npm --prefix frontend run build

> tsc -b --noEmit           -> 0 errors (strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, 0 any)
> eslint . --max-warnings 0 -> 0 errors, 0 warnings
> tsc -b && vite build      -> ✓ 1031 modules transformed, built in 26.23s
  dist/index.html                     1.06 kB │ gzip:   0.57 kB
  dist/assets/index-FP_hbnrW.css     28.53 kB │ gzip:   5.07 kB
  dist/assets/index-CWJxDJxK.js   1,411.94 kB │ gzip: 404.60 kB
```

### 3. E2E TypeScript & Live Full-Stack Playwright Suite (`11 / 11 Passed`)
```text
Command: npm --prefix e2e run typecheck && npm --prefix e2e run test

> tsc --noEmit -> 0 errors
Running 11 tests using 1 worker

  ok  1 [chromium] › tests\accessibility.spec.ts:5:3    passes WCAG 2.1 AA axe-core checks with zero console or page errors (5.9s)
  ok  2 [chromium] › tests\accessibility.spec.ts:28:3   supports full WAI-ARIA keyboard navigation across all 4 audience tabs (4.5s)
  ok  3 [chromium] › tests\accessibility.spec.ts:77:3   renders split-scroll impact story landmarks and switches pinned milestone artifacts (3.9s)
  ok  4 [chromium] › tests\accessibility.spec.ts:101:3  obeys prefers-reduced-motion: reduce across hero, split-scroll text, and 3D stage (7.2s)
  ok  5 [chromium] › tests\performance-a11y.spec.ts:19:3  profiles real requestAnimationFrame timing and Long Tasks during scroll & 3D orbital interaction (5.0s)
  ok  6 [chromium] › tests\performance-a11y.spec.ts:129:3 verifies full persisted Student-to-Company journey across page reload with zero network demerit leakage (5.7s)
  ok  7 [chromium] › tests\performance-a11y.spec.ts:206:3 passes WCAG 2.1 AA Axe-core across all 4 audience tabs and open Judge Inspector Drawer (26.6s)
  ok  8 [chromium] › tests\recruiter-verifier.spec.ts:5:3  simulates Pause-on-Loss streak ladder and verifies 1-click Recruiter SD-JWT with zero demerit leaks (7.4s)
  ok  9 [chromium] › tests\recruiter-verifier.spec.ts:64:3 opens Judge Inspector Drawer, displays live SD-JWT privacy diff, passes WCAG 2.1 AA, and closes on Escape (7.5s)
  ok 10 [chromium] › tests\speaker-booth.spec.ts:5:3    interacts with all 5 orbital circles via keyboard, joins a circle, and toggles 2D accessible map (23.3s)
  ok 11 [chromium] › tests\speaker-booth.spec.ts:57:3   runs simulated 30s pitch SSE stream and mints verifiable SD-JWT badge with zero WCAG violations (10.9s)

  11 passed (2.0m)
```
