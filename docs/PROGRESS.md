# Progress ledger · 13 December 2026

| Phase | Current state | Evidence |
|---|---|---|
| Governance | Owner engineering directives added and linked from AGENTS.md | [Directives](ENGINEERING_DIRECTIVES.md), d580497 |
| 0 · Baseline and trust | Source, baseline build and rendered views checked. Trust fixes retained | [Baseline](BASELINE_AUDIT.md), 318426d, 680a1d9 |
| 1 · Design | Journey map, wireframes, visual rules and copy provenance recorded | [Design](DESIGN.md), 9eb1f31, [sources](SOURCES.md) |
| 2 · Public experience | Shell, direct URLs, discovery, community, details and missing-page recovery verified locally | 84a6904 and [captures](RELEASE.md) |
| 3 · Workflows | Database-backed interest, application, brief, publication, queues, roles, transitions and offline operator setup tested | d580497, 832a899, 84a6904 |
| 4 · Immersion | Optional 3D and equivalent HTML route, keyboard and forced context loss verified | [3D capture](evidence/network-3d.webp), network.spec.ts |
| 5 · Integration | Studio, sessions, genuine verifier, tamper and revocation regressions passed | speaker-booth, recruiter-verifier and right-wrong-inputs suites |
| 6 · Qualification | Local checks passed, including restart. Hosted launch remains open | [Release and acceptance evidence](RELEASE.md), [operations](OPERATIONS.md) |
| 7 · Submission | Walkthrough ready. No external submission or live deployment performed | [Script](DEMO.md) |

Review brand, initiative and intake terms, privacy and retention with InteractUp. Configure staging, test hosted restoration and independent transcription with consent, verify real devices and assistive technology, then decide on launch. For the latest remote build check the [Actions history](https://github.com/Mohamed-529/Reimagining-interactup/actions).

## Historical milestones

2026-12-13: GitHub connector source inspection and historical CI job results verified. Local git clone failed DNS resolution. No new application tests or screenshots; no application code changed. Next: obtain runnable checkout with dependencies and browser, remediate T01–T03, investigate T04–T05, execute acceptance tests and record evidence before committing code. Stakeholder validation remains outstanding.

2026-12-13: GitHub-connected review identified and patched misleading preview verification, unsourced public metrics and transcript-only credential eligibility. An internal validation branch is used solely to run CI, with no PR. Promotion directly to main depends on green checks; live visual testing and deployed-storage confirmation remain separately outstanding.

2026-12-13: Trust remediation promoted directly to main, commit `318426d`. Validation branch CI run `49057117101` succeeded across all 3 jobs before promotion. Scope: landing credential preview honesty, zero-state accuracy, unsourced impact-claim removal, trusted STT policy and defense-in-depth badge mint guard. Manual 360/768/1440 screenshots, real hosted MongoDB configuration and stakeholder-approved content remain open.

Network backend milestone · 13 December 2026. Added typed catalogue, application, review and collaboration contracts. Local MongoDB 7.0.26, Ruff lint/format and 92 backend tests passed, including competing writes, reconnect, invalid transitions, throttling and applicant isolation. Browser integration follows. See DESIGN.md, SOURCES.md and ENGINEERING_DIRECTIVES.md.

Operator and evidence milestone · 13 December 2026. Verified offline creation, duplicate refusal and zero account promotion. Added bounded speech-provider retries and neutral upload names. Ruff passed and all 96 backend tests passed against local MongoDB. Repeated the production-mode HTTPS and MongoDB restart exercise successfully.

Interface and browser milestone · 13 December 2026. Verified the public routes, 2D and optional 3D map, student application, collaboration and admin journeys, Studio and verifier. Reviewed 24 captures at four widths plus the WebGL and baseline views. Both TypeScript checks, ESLint, production build and all 26 Playwright tests passed locally with MongoDB. Entry JavaScript fell from 549.98 to 79.83 kB gzip. A deferred 953 kB graphics chunk still triggers a Vite warning.

Release follow-up · 13 December 2026. A failing slow-loading regression reproduced mobile footer movement on Explore and Partners. Reserved the remaining viewport during loading, then remeasured CLS at zero in both samples. The last build passed both TypeScript checks, ESLint and all 27 Playwright tests. See the linked release report for test and performance limitations.

Timing stability follow-up · 13 December 2026. Removed the delayed exit gap and opacity fade on Studio audience tab switches so the active tab always resolves to a full-contrast mounted tabpanel on the first visible frame, and refactored `AuthModal` to unmount on close with synchronous `useLayoutEffect` focus so reopening registration clears previous inputs without focus races. Verified locally with strict TypeScript, zero-warning ESLint, production Vite build, Ruff, 90 non-MongoDB backend tests (6 MongoDB integration tests run in CI), and 28 repeated Playwright/Axe passes at `--retries=0` covering first-visible-frame tab binding, blank registration reopen, and HTTP 409 duplicate-email assertions.

## Lifecycle expansion · 13 December 2026

Based on 2475817. Identity provisioning landed in 40c44ad, the shared MongoDB services and API in a1a6e0d and role-based workspaces in 83276ff. [API and deployment notes](LIFECYCLE.md) and [walkthrough](DEMO.md).

| Phase | Integrated acceptance evidence |
|---|---|
| 1 · Identity | Operator-only partner creation, active grants and revocation. Tenant, role, concurrent grant, CSRF and throttle tests |
| 2 · Workspace | Proposal, timeline, messages and verified historical linking. Original reference survives MongoDB and API process restarts |
| 3 · Decisions | Review, endorsement, owner approval, draft, publish, apply, select and close. Competing writes produce one winner |
| 4 · Delivery | Persistent fanout, read state, preference controls, lease recovery, unconfigured mail and simulated provider outage |
| 5 · Outcomes | QR rotation, expiry, duplicate rejection, corrections, approval, feedback and record verification |
| 6 · Impact | MongoDB cohort aggregates checked against an executed programme. Partner scope, invalid dates and visible counts tested |

Local integrated gates for phases 1–6 passed on the combined tree. TypeScript in both projects, ESLint, Ruff lint and format, 101 Pytests on MongoDB 7, production build and 28 Chromium tests without retries. Axe checks include operator, partner, student and programme verification views. A separate TLS production-mode restart check retained the session, linked case and review timeline. Review captures at [375](evidence/partner-375.webp), [768](evidence/partner-768.webp) and [1440](evidence/partner-1440.webp).

Lighthouse lab performance/accessibility on the compiled preview measured 100/100 for home mobile and desktop, 98/100 for signed-out workspace mobile. LCP was 1.58 s, 0.56 s and 2.22 s respectively, with zero CLS. Main JavaScript increased from 79.87 to 80.00 kB gzip. Workspace adds a lazy 5.08 kB gzip JS chunk. The existing 953 kB uncompressed 3D chunk still triggers Vite's size advisory.

Creative review covers the linked timeline, register and outcome views alongside the preserved Living Network. Quality evidence is automated and visual, with no claim of exhaustive manual WCAG certification. Field performance, physical device scanning, live email, partner policy approval and independent product acceptance remain open.

Studio theme, sticky story and button follow-up · 14 December 2026. Unified `/studio` onto the site-wide warm paper (`#fcfbf8`) light editorial theme across CSS tokens, cards, 2D/3D orbital visuals, waveform bars and Recharts telemetry; fixed `.story-split-grid` (`align-items: stretch`) so the right milestone column stays sticky across all four chapters while sliding horizontally (`translateX`) with a synchronized progress rail and without redundant `01–04` buttons; wired signed-out Studio, Speaker Booth and Growth Passport buttons directly to `AuthModal` (replacing the dead disabled `<label>` on `Upload Audio Clip` with an accessible `<button>`), and reset stale scenario state on prompt switches.

### Studio regression fixes · 14 December 2026

Speaker Booth now discards pending audio work when the scenario changes. Growth Passport shows pause protection only after the server confirms the change. On stacked screens, selecting a story chapter moves focus to its preview and scrolling preserves that choice.

Four Chromium regression tests cover a rejected pause followed by retry and reload, delayed audio metadata, and chapter selection at 375 and 768 px. The original implementation failed all four cases. The standalone SonarJS scan went from 143 findings to zero across 57 TypeScript source files. The frontend lint command now runs the recommended SonarJS rules in CI.

### Audience-specific redesign · 14 December 2026

Implementation `51adf56` adds a switchable editorial cover, catalogue previews and milestones, modelled workshop, network camera focus, data feature, attendance register filters, student journal, queue controls, microphone time ruler and server-derived sharing. [Open the visual review](evidence/direction/README.md) for comparisons, videos, checks and performance measurements. The [reference inventory](SOURCES.md) records the scope of the external audit.

The first pass exposed contrast loss during motion, repeated eligibility content and a mobile intake field below the first screen. After correction all eight focused checks and the complete browser suite passed. Prior to local release, TypeScript in both projects, ESLint including SonarJS, Vite build, Ruff lint and formatting, 101 MongoDB-backed Pytests and 38 Chromium tests including Axe passed without retries. No backend schema or permission changes. Rollback can revert the application commit without migrating data.

Performance follow-up `abe86a6` removed the dependency on the shared Motion bundle from Explore. All 38 browser tests passed again without retries. Mobile Lighthouse performance measured 100 for home, 97 for Explore and 98 for Partners. See the review for transfer costs, baseline metrics and limitations. Revert the performance follow-up before reverting the design commit if rolling back both.
