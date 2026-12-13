# InteractUp release review · 13 December 2026

Local build, browser and persistence evidence for the public redesign. See [operations](OPERATIONS.md) for deployment gates, [progress](PROGRESS.md) for milestones and [GitHub Actions](https://github.com/Mohamed-529/Reimagining-interactup/actions) for remote runs. The earlier root verification record describes the legacy product.

## Responsive evidence

These are Chromium captures of the running site, stored as WebP. The baseline images show the original first viewport. The other rows show the full document after loading. Desktop capture height was 920 px, tablet 1024 px and phones 800 px. The [3D view](evidence/network-3d.webp) used a 1440 × 1000 viewport with software WebGL.

| Screen | 360 | 375 | 768 | 1440 |
|---|---|---|---|---|
| Original homepage | [Phone](evidence/before-360.webp) | — | [Tablet](evidence/before-768.webp) | [Desktop](evidence/before-1440.webp) |
| Homepage | [360 px](evidence/home-360.webp) | [375 px](evidence/home-375.webp) | [768 px](evidence/home-768.webp) | [1440 px](evidence/home-1440.webp) |
| Explore | [360 px](evidence/explore-360.webp) | [375 px](evidence/explore-375.webp) | [768 px](evidence/explore-768.webp) | [1440 px](evidence/explore-1440.webp) |
| Startup Launchpad | [360 px](evidence/explore-startup-launchpad-360.webp) | [375 px](evidence/explore-startup-launchpad-375.webp) | [768 px](evidence/explore-startup-launchpad-768.webp) | [1440 px](evidence/explore-startup-launchpad-1440.webp) |
| Living Network | [360 px](evidence/ecosystem-360.webp) | [375 px](evidence/ecosystem-375.webp) | [768 px](evidence/ecosystem-768.webp) | [1440 px](evidence/ecosystem-1440.webp) |
| Community and impact | [360 px](evidence/impact-360.webp) | [375 px](evidence/impact-375.webp) | [768 px](evidence/impact-768.webp) | [1440 px](evidence/impact-1440.webp) |
| Collaboration Studio | [360 px](evidence/partners-360.webp) | [375 px](evidence/partners-375.webp) | [768 px](evidence/partners-768.webp) | [1440 px](evidence/partners-1440.webp) |

Review covered the header, goal labels, portrait crop, catalogue, long eligibility text, connected topics, contact entry and footer. Changes after inspection included moving the first partner fields ahead of supporting copy on phones, correcting narrow-screen wrapping and removing overflow from visually hidden Studio controls. The 3D label layer now stays in React's DOM tree so losing the WebGL context preserves the selected topic without an unmount error.

## Measurements

The baseline was a fresh build of 680a1d9. Vite reported 1,919.39 kB entry JavaScript (549.98 kB gzip) then 254.23 kB (79.83 kB gzip), an 85.5% gzip reduction. CSS grew from 56.05 to 70.39 kB (10.07 to 13.85 kB gzip). The home page loaded one 254,231-byte JavaScript resource in the screenshot run. The deferred shared graphics chunk remains 953.27 kB (256.24 kB gzip) and triggers a Vite size warning. The speaking booth is also lazy. Entry savings do not represent total bytes if a user opens every tool.

| Page | Lighthouse performance | Accessibility | LCP | CLS | TBT |
|---|---:|---:|---:|---:|---:|
| Original home, mobile | 48 | 100 | 5.46 s | 0.318 | 462 ms |
| Home, mobile | 100 | 100 | 1.59 s | 0 | 8 ms |
| Home, desktop | 100 | 100 | 0.55 s | 0 | 0 ms |
| Explore, mobile | 99 | 100 | 2.23 s | 0 | 49 ms |
| Partners, mobile | 99 | 100 | 2.09 s | 0 | 23 ms |

[Extracted lab measurements](evidence/lighthouse.json) include the intermediate runs where Explore and Partners had layout shifts of 0.120 and 0.137. Lighthouse attributed both to the footer. A deliberately delayed chunk reproduced the failure. The main area now reserves the viewport below the header during loading. The regression passed and both repeat measurements recorded zero shift.

Single local samples using Chromium 156, Lighthouse 13.8.0, simulated throttling, production assets and Vite preview on loopback. Reproduce with the services from the README and `npm --prefix frontend run preview`. Use `npx lighthouse@13.8.0 http://localhost:4173/explore --only-categories=performance,accessibility --output=json --output-path=explore.json`. Repeat for / and /partners. Add `--preset=desktop` for desktop. Local lab values vary. TBT is a lab measure. Field p75 LCP, INP and CLS need consented production traffic.

## Engineering evidence

- Both strict TypeScript checks, zero-warning ESLint, production build, Ruff lint and format passed. The backend suite passed 96 tests with MongoDB 7.0.26 enabled. Tests include malformed payloads, origin checks, throttling, CSRF, owner and tenant isolation, duplicate and concurrent writes, stale versions, missed deadlines, provider retries and tamper rejection.
- Browser tests use a real API, isolated database, generated operator and production frontend. They exercise anonymous search, direct loads and history, application and review, college and company receipts, failed requests, 2D, forced WebGL context loss, reduced motion, mobile navigation, keyboard and Axe scans, Studio, authentication, selective disclosure and revocation. [New browser checks](../e2e/tests/network.spec.ts) and [database checks](../backend/tests/test_network.py) can be run using the README.
- Production-mode local restart check used a separate mongod, local TLS with a trusted test certificate, persistent P-256 issuer key and session secret, secure cookies and disabled fallback. An authenticated operator changed a saved enquiry to reviewing with CSRF. Both processes stopped. New processes opened the same database and accepted the existing session. The retrieved reference, state and two audit events matched. This does not establish hosted availability, replica failover or backup recovery.
- Test-mode guided transcripts and simulated provider responses validate the application rules. An actual paid speech-provider call, physical device and screen-reader sessions, production infrastructure and end-user adoption remain unverified.

The [final local suite](evidence/local-checks.txt) ran 27 Chromium tests. The lab samples and screenshots above use the public build after the footer fix. A subsequent cleanup removed redundant whitespace from Studio and admin React fragments and named the Studio history limit. Entry gzip changed by 0.01 kB. The displayed bundle figures come from the final Vite build.

## Independent acceptance review

Each row records evidence or a specific open question. Visual judgements are internal design reviews. They do not establish user preference, approval or a competition outcome.

| Criterion | Evidence and disposition |
|---|---|
| **Creativity** · identity | Reviewed the original mark, student illustration and recurring orbital controls at four widths. Official brand sign-off remains open. |
| Purposeful immersion | Selecting a node filters real programme links. The centre opens Partners. 2D and 3D paths were exercised. |
| Interactive storytelling | The goal-to-project story links to documented examples and actions. Studio's keyboard-accessible milestone story passed its browser test. Memorability needs user research. |
| Discovery | Six labelled goals provide a reason, audience and search filters with shareable URLs. No opaque recommendation service. |
| Collaboration Studio | Organisation-specific guidance, an editable suggested pathway and a reviewable three-step brief were exercised for a college and a company. |
| **Quality** · design system | Shared Inter, Instrument Serif, violet, ink, paper, spacing, form and focus rules across public pages. Dark Studio preserves the legacy workspace. |
| Responsive review | 24 public captures above plus a 3D view and three baselines. Automated overflow checks include member routes. |
| Functional journeys | Confirmed cases, reloads and review transitions in Playwright. Storage verified after both process restarts. |
| Accessibility | No reported violations for the tested Axe rules and states. Keyboard, Escape, focus and motion checks passed. Manual assistive technology and broader WCAG 2.2 AA review remain open. |
| Security | Server-side permissions, CSRF, role and tenant restrictions, throttling, invalid data, races and signed-token regressions passed. |
| Performance | Entry size and Lighthouse improved in the local comparison. Field data and device GPU profiling remain open. |
| **Real-world potential** · browsing | Search, route reload, direct links, back navigation and an unavailable listing were exercised without authentication. |
| Student action | An operator published a dated opening in an isolated test. A student applied and saw the accepted decision after reload. No public opening is implied. |
| Institutional intake | Two organisation types received server references and persisted consent, requirements and review history. |
| Review | Admin can make only permitted status moves. Competing updates cannot both win the same transition. |
| Content | Admin can create, edit, publish and expire listings. Static brand, narrative copy and taxonomy changes still require a code release. |
| Production readiness | **Open.** Deployment runbook and local production-mode restart verified. Hosting, operational owners, retention, content approval, provider consent and hosted recovery require validation. |

### Six engineering checks

- **Logic** — Back-to-back submits are guarded in the client and database. A failed brief retains in-page fields. Refresh clears unsent contact data. Check existing references after ambiguous failures.
- **Security** — Operator-only queues and owner-scoped history. No live operator, keys, service credentials or contact data included.
- **Craft** — Inspected captures, fallback and context-loss behaviour. Long-duration GPU memory behaviour is unmeasured.
- **Performance** — Batch insert-only directory setup, indexed queue sort, list queries without per-row lookups and lazy graphics. Revisit full catalogue reads and client filtering as volume grows.
- **Modularity** — New contracts, hooks, request handlers, services and repositories have separate responsibilities. Older Studio and database modules still contain long functions and broad internal types. A repository-wide 50-line limit has not been established.
- **Cleanliness** — Static checks passed. The public entry omits legacy experiments and diagnostics. The administrator inspector requires /studio?debug=1. Older unused components remain in source for rollback.
