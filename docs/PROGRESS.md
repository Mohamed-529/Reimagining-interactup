# Progress ledger

| Phase | Status | Evidence |
|---|---|---|
| Governance | Implemented | AGENTS.md f40a7ee; MASTER_PLAN.md 6a9b797 |
| 0 Baseline audit and trust fixes | Code fixes verified; visual and hosted deployment checks outstanding | BASELINE_AUDIT.md; commit 318426d validated by CI run 49057117101; T04 production fallback restrictions confirmed in source and tests |
| 1 Product/design architecture | Planned | MASTER_PLAN.md |
| 2 Public shell and discovery | Planned | |
| 3 Business workflows | Planned | |
| 4 Signature immersion | Planned | |
| 5 Studio integration | Planned | |
| 6 Release qualification | Planned | |
| 7 Submission | Planned | |

2026-12-13: GitHub connector source inspection and historical CI job results verified. Local git clone failed DNS resolution. No new application tests or screenshots; no application code changed. Next: obtain runnable checkout with dependencies and browser, remediate T01–T03, investigate T04–T05, execute acceptance tests and record evidence before committing code. Stakeholder validation remains outstanding.

2026-12-13: GitHub-connected review identified and patched misleading preview verification, unsourced public metrics and transcript-only credential eligibility. An internal validation branch is used solely to run CI, with no PR. Promotion directly to main depends on green checks; live visual testing and deployed-storage confirmation remain separately outstanding.

2026-12-13: Trust remediation promoted directly to main, commit `318426d`. Validation branch CI run `49057117101` succeeded across all 3 jobs before promotion. Scope: landing credential preview honesty, zero-state accuracy, unsourced impact-claim removal, trusted STT policy and defense-in-depth badge mint guard. Manual 360/768/1440 screenshots, real hosted MongoDB configuration and stakeholder-approved content remain open.

Network backend milestone · 13 December 2026. Added typed catalogue, application, review and collaboration contracts. Local MongoDB 7.0.26, Ruff lint/format and 92 backend tests passed, including competing writes, reconnect, invalid transitions, throttling and applicant isolation. Browser integration follows. See DESIGN.md, SOURCES.md and ENGINEERING_DIRECTIVES.md.

Operator and evidence milestone · 13 December 2026. Verified offline creation, duplicate refusal and zero account promotion. Added bounded speech-provider retries and neutral upload names. Ruff passed and all 96 backend tests passed against local MongoDB. Repeated the production-mode HTTPS and MongoDB restart exercise successfully.

Interface and browser milestone · 13 December 2026. Verified the public routes, 2D and optional 3D map, student application, collaboration and admin journeys, Studio and verifier. Reviewed 24 captures at four widths plus the WebGL and baseline views. Both TypeScript checks, ESLint, production build and all 26 Playwright tests passed locally with MongoDB. Entry JavaScript fell from 549.98 to 79.83 kB gzip. A deferred 953 kB graphics chunk still triggers a Vite warning.
