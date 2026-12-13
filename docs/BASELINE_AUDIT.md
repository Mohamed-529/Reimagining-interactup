# Phase 0 — Baseline audit
Date: 2026-12-13. Inspected main f40a7ee8bc2af6b5649fab970293a91b310fd0e4. Historical baseline. The follow-up below supersedes the original local execution blocker.

## Evidence
- README, VERIFICATION_EVIDENCE.md, CI workflow, recruiter-verifier and performance-a11y specs inspected.
- GitHub Actions run 47597744011 (Dec 6, application commit b3c02a5): all three jobs successful, including frontend type/lint/build, backend Ruff/Pytest with MongoDB service, Playwright/Axe. https://github.com/Mohamed-529/Reimagining-interactup/actions/runs/47597744011
- Dec 2 report records 19 backend tests and 11 E2E passes, 1,411.94 kB JS (404.60 kB gzip), 59.9 estimated FPS in one profile. Historical, not fresh measurements. Its local HTTP tests used memory fallback; later CI includes MongoDB integration, so do not conflate these environments.
- Local clone failed: Could not resolve host github.com. No fresh build, browser screenshots, API execution or deployment checks performed.

## Findings and disposition
| ID | Evidence | Decision | State |
|---|---|---|---|
| T01 | LandingPassportPreview.tsx toggled previewVerified without API | Now labels the card an unverified illustration and navigates to the live verifier | Verified by CI; live checks pending |
| T02 | audiences.ts, SeasatsScrollStage.tsx and SplitScrollStory.tsx included unverified reach and case statistics | Replaced with product-capability descriptions or clearly labelled illustrations | Verified by CI; live checks pending |
| T03 | Preview defaulted to example circles when zero joined | Card displays the actual joined-circle count, including zero | Verified by CI; live checks pending |
| T04 | Production memory-fallback concern | Source and tests confirm production rejects fallback, requires MongoDB, and returns 503 on storage outage; README clarified. Live hosted instance still unverified. | Code-level pass; deployment pending |
| T05 | Transcript-only stream previously earned streaks/badges on every environment | New server provenance policy requires independently transcribed uploaded audio outside isolated test mode; badge mint rechecks provenance | Verified by CI; live checks pending |
| UX01 | useRoutePath.ts only landing/studio and verifier alias | Introduce public discovery and partnership routes in Phase 2 | Planned |
| UX02 | SeasatsScrollStage focuses on speaking and streaks | Reposition public narrative around organisation | Planned |
| UX03 | Multiple 3D and technical inspector surfaces | Preserve useful network; move diagnostics away from public journey | Planned |
| PERF01 | Historical entry bundle 1.4 MB | Measure fresh baseline; lazy-load workspace and 3D | Planned |

## Preserve
Auth, CSRF, role and tenant boundaries, real credential verification/revocation, MongoDB integration, speaking workflows, reduced-motion support and regression tests. No application deletions or edits made.

## Trust fix acceptance tests
- Landing preview never claims authenticity, valid signature or active credential without server verification.
- Zero joined circles displays zero, not fabricated membership.
- CTA opens real verifier; valid, tampered and revoked tokens retain expected behavior.
- Unsourced metrics removed or supported by approved evidence.
- Demo/simulated audio cannot be passed off as real earned evidence; test negative cases.
- Typecheck, lint, build, relevant backend and Playwright tests pass before main application commit.

## Remaining gate
Capture actual rendered screenshots at 360/768/1440 widths, keyboard and reduced-motion/no-WebGL checks, fresh build/test outputs and real deployment storage check. Confirm actual initiative catalogue and partnership requirements with organisation. No claim of phase completion until evidence exists. No PR; direct main application edits only after validation per AGENTS.md.

## Validated remediation and remaining checks

- Playwright: preview shows 'Not verified', '0 / 5 Joined' and the verify CTA navigates to the real verifier.
- Backend: provenance policy rejects guided transcripts and browser-only transcription outside test; accepts audio with independent server STT; legacy badge mint path rejects unsupported provenance.
- Test-mode deterministic transcript fixtures remain isolated and are not production evidence.
- Completed: GitHub Actions run 49057117101 passed Ruff, Pytest with MongoDB integration, TypeScript, ESLint, production build, and Playwright/Axe on the candidate commit 318426d before direct main promotion.
- Still needed for final phase closure: rendered screenshot review on representative viewports and live production MongoDB configuration checks. These are not claimed as complete.

## Phase 0 implementation outcome (2026-12-13)

Trust fixes T01, T02, T03, and T05 were promoted to main at commit `318426d` after passing all three quality jobs: https://github.com/Mohamed-529/Reimagining-interactup/actions/runs/49057117101. T04 already had production fail-fast guards and MongoDB integration tests; README wording was corrected. The production deployment itself and human visual review across screen sizes have not been independently checked. No repository ZIP, PR or force-push was needed.

## Local follow-up · 13 December 2026

A working checkout of main at 680a1d9 was obtained. The previously blocked local build and screenshot checks were completed. Compared the unvalidated lazy import experiment in 9e80439 and kept component-level splitting with a public shell that remains visible while routes load. UX01–03 have working replacements. PERF01 is measured in the [release report](RELEASE.md). Removed unsourced circle attendance and batch timings, retained true membership counts and replaced simulated microphone readings with an opt-in check. The production-mode database restart exercise is local. No live account, hosted environment or InteractUp partnership was verified.
