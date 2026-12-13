# InteractUp — Deployment-First Reimagination Blueprint

**Baseline:** `main` @ `b3c02a5166e6c5176eb1a330e3564aa7f874015b` (reviewed December 13, 2026).  
**Goal:** A memorable public experience **and** a realistic website InteractUp could choose to deploy.  
**Status:** Architecture and scope proposal; not an assertion of tested production readiness.

## What to preserve

- FastAPI, MongoDB abstraction, authentication, CSRF and role controls.
- Server-side speaking sessions, privacy-safe signed credentials, recruiter verification and revocation.
- Existing 3D code and reduced-motion/2D alternatives as a reusable technical foundation.
- Automated tests and CI; extend them, do not delete them merely to simplify the redesign.

## Verified product gaps in the current code

1. `frontend/src/App.tsx` exposes only a landing/showcase and a studio. There are no dedicated public Explore, Program Detail, Partnership, Impact or Contact routes.
2. `SeasatsScrollStage.tsx` leads with speaking streaks, campus circles and recruiter credential verification. This demonstrates engineering but underrepresents InteractUp's wider initiatives, events and brand/campus partnerships.
3. `LandingPassportPreview.tsx` toggles `previewVerified` locally on click and displays **Verified Authentic** without invoking the verification API. Replace with an explicitly labeled *illustrative preview*, or run the actual verification API before making a cryptographic authenticity claim.
4. `AUDIENCE_PROFILES` contains quantified statements (5,000+ builders, 400+ cases, 300+ breakthroughs), program names and benefits not substantiated in the repository. Show only organisation-approved, source-backed metrics. Do not equate test fixtures with customer data.
5. The public journey uses a studio-first call to action instead of letting anonymous visitors immediately browse real programmes and corporate/campus opportunities.
6. The repo's December 2 evidence document reports tests on an in-memory fallback rather than a real production MongoDB instance; repeat persistence, security and load testing with a configured production-like database before claiming deployment readiness.
7. The documented production JS entry bundle was ~1.4MB uncompressed, ~405KB compressed; run current Lighthouse/Web Vitals assessments and evaluate lazy-loading 3D/studio/chart modules.
8. Existing `useRoutePath.ts` supports only `landing`/`studio` (plus verifier alias); it must support discoverability, shareable detail URLs, deep links and a not-found state.

## Product definition: three promises

1. **Discover:** Any visitor can understand the organisation, find initiatives and see an opportunity's eligibility, dates, location and next step without registering.
2. **Participate:** Students can submit an application, receive a reference, see its status and optionally use the existing private growth tools.
3. **Collaborate:** Colleges and brands can explain their objective, see relevant InteractUp services and submit a structured partnership enquiry.

## Public sitemap

- `/` — Editorial brand story; credibility and concise entryways.
- `/explore` — Searchable opportunities/initiatives with category and audience filters; avoid fake urgency.
- `/explore/:slug` — Accessible detail template: organiser, format, dates, eligibility, location, next action.
- `/ecosystem` — One purposeful interactive network/atlas with accessible 2D fallback, linked to real initiatives.
- `/impact` — Evidence-backed outcomes and human stories; sources and dates for each figure.
- `/partners` — Campus and company pathways plus a collaboration brief builder.
- `/studio` — Preserve protected speaking/circle/passport tools under authenticated workspace.
- `/verify` — Preserve existing real cryptographic credential verification.
- `/account/applications` — Status history for signed-in applicants.
- `/admin` — Role-restricted programme, application and enquiry operations (scope for implementation, not present today).

No site-wide technical inspector in production user journeys; expose it in `?debug=1` for authorised demo/admin mode.

## Creative direction — controlled immersion

- Keep the strength of the existing obsidian editorial hero, but rewrite copy around InteractUp's actual mission, not exclusively speaking fluency.
- **One** signature immersive network, useful for navigation rather than ornamental 3D. Click/tap/keyboard selects an initiative; always provide HTML/2D access.
- Human-led case stories and photographs on relevant pages; obtain source permission.
- Two font families for public surfaces; one strong accent and semantic status colours; same spacing, focus treatment and components everywhere.
- Short nonblocking transitions; reduced-motion parity; no scroll hijacking, fake counters or decorative hardware telemetry.
- As a public site's primary CTA, “Explore opportunities” should work without a login. Secondary CTA: “Partner with us”.

## Functional delivery, in order

### P0 — Trust and foundation
- Fix the local-only “Verified Authentic” label.
- Audit factual claims and remove/relabel unsourced statistics.
- Capture baseline screenshots and tests; maintain a rollback path.
- Add routing with semantic navigation, 404 and direct-link support.
- Confirm actual registration and partnership business requirements with InteractUp (unknown; do not claim official integration).

### P1 — Deployment-value MVP
- CMS-backed initiative/opportunity collection with `draft/published/expired` and automatic expiry.
- Public search and filtering; opportunity details, application action.
- Backend validation, consent, rate limiting, captcha/spam strategy and persistence for partnership enquiries.
- Admin view for enquiries and programme updates with least-privilege role checks.
- Application status tracking if time allows; do not claim it works before it does.

### P2 — Signature experience
- Editorial homepage, audience routes and interactive ecosystem explorer.
- Authentic community impact narratives and case studies.
- Progressive loading and non-WebGL mobile/reduced-motion fallback.

### P3 — Existing feature integration
- Speaking studio, circles and Growth Passport remain available as optional member growth tools; do not make them the entire public site's identity.

## Engineering acceptance criteria

- No “verified” claim without server response; no synthetic user statistics passed off as real.
- Authenticated updates validated server-side, with role checking and CSRF where applicable.
- Persistent application/enquiry records and proper status transitions in a real datastore.
- Browser navigation, direct URLs and back/forward history work.
- Keyboard functionality and WCAG 2.2 AA target; automated Axe tests plus human walkthrough.
- Content is editable without code deploy; stale programmes automatically leave active listings.
- CI green; test meaningful happy/negative paths; representative mobile and desktop Lighthouse runs.
- 3D loads only when appropriate; real-world Core Web Vitals targets LCP <=2.5s, INP <=200ms, CLS <=0.1 (75th percentile, representative traffic).
- A deployer can configure secrets, database, domain, backups and operations from clear documentation.

## Demo journey

1. Anonymous student visits the homepage, browses by goal, opens an initiative and applies.
2. Applicant receives a submission reference and can see its status after authentication.
3. Company visits Partners, builds a structured campus activation brief and submits it.
4. Administrator reviews the enquiry and updates opportunity data.
5. Show a consented verified student credential in the existing genuine verifier.
6. Switch to accessible 2D mode and a smaller screen to prove the experience is usable.

## Not in scope

Generic AI chatbot; blockchain credentials; recruiter scoring of personal psychology; huge CRM, autonomous agents, separate dashboards for every audience; three different 3D scenes; unverified company logos; decorative promises of real reach.

## Immediate file strategy

**Refactor**, don't wipe:
- `frontend/src/App.tsx`: move auth and student state to providers/hooks; introduce real public routing.
- `frontend/src/components/storytelling/SeasatsScrollStage.tsx`: retain 3D chassis; rewrite editorial story and a clear public CTA.
- `frontend/src/components/storytelling/LandingPassportPreview.tsx`: remove the false verification impression.
- `frontend/src/data/audiences.ts`: source-approved audience-specific content, no invented numbers.
- `frontend/src/styles/global.css`: separate shared design tokens, landing, workspace styles; reduce accidental style coupling.
- `backend/app/api/routes/`: add validated opportunities, applications and enquiries without modifying working credential logic.

**Consider retiring from the public experience**: floating judge inspector, debug metrics, redundant 3D previews and duplicated preview features. Do not delete backend/auth/security tests.

## Decision standard

A feature ships only if it serves a documented audience goal, improves clarity, demonstrates distinctive craft, works across input methods and can be explained as valuable to the organisation. The prize is discretionary; this plan is designed to meet the published criteria, not a claim of guaranteed success.
