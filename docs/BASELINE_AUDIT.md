# Phase 0 — Baseline audit
Date: 2026-12-13. Inspected main f40a7ee8bc2af6b5649fab970293a91b310fd0e4. Status: source audit recorded; trust remediation and visual/runtime qualification blocked.

## Evidence
- README, VERIFICATION_EVIDENCE.md, CI workflow, recruiter-verifier and performance-a11y specs inspected.
- GitHub Actions run 47597744011 (Dec 6, application commit b3c02a5): all three jobs successful, including frontend type/lint/build, backend Ruff/Pytest with MongoDB service, Playwright/Axe. https://github.com/Mohamed-529/Reimagining-interactup/actions/runs/47597744011
- Dec 2 report records 19 backend tests and 11 E2E passes, 1,411.94 kB JS (404.60 kB gzip), 59.9 estimated FPS in one profile. Historical, not fresh measurements. Its local HTTP tests used memory fallback; later CI includes MongoDB integration, so do not conflate these environments.
- Local clone failed: Could not resolve host github.com. No fresh build, browser screenshots, API execution or deployment checks performed.

## Findings and disposition
| ID | Evidence | Decision | State |
|---|---|---|---|
| T01 | LandingPassportPreview.tsx toggles previewVerified without API | Remove simulated authenticity, retain real verifier CTA | Open |
| T02 | audiences.ts and SeasatsScrollStage.tsx include unsupported reach and outcome claims | Remove or source and date each claim | Open |
| T03 | Preview defaults to named circles when zero joined | Display actual zero; distinguish examples from account data | Open |
| T04 | README deployment allows ephemeral memory | Clearly label demo mode; verify production fails safely without persistent storage | Open |
| T05 | E2E uses simulated pitch button to earn a streak | Inspect production availability and server enforcement; ensure simulation cannot mint genuine earned credentials | Investigation required |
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
