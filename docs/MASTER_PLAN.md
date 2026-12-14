# InteractUp — Master Product and Execution Plan

The public implementation and its local checks are recorded in [Progress](PROGRESS.md). The blueprint below preserves the original design hypotheses. Organisation approval, a hosted rehearsal and competition submission are still open. Read AGENTS.md before editing.

## North star and challenge requirements
Deliver exceptional creativity, exceptional quality and exceptional real-world potential independently. The owner's supplied challenge wording emphasizes visually impressive, intuitive, interactive, genuinely useful experiences for students, colleges, companies and visitors, plus actual deployment potential, digital presence, brand attraction and collaboration. The existing site is a starting point, not a design limitation. Prize outcomes are discretionary and never an engineering acceptance metric.

## Product thesis
Discover → Participate → Collaborate. A public community platform, not merely a speaking-tool showcase. Three signature experiences: Living Network (one navigable immersive ecosystem), Your Next Move (goal-based discovery extending existing recommendations), Collaboration Studio (structured brand/college enquiries). Preserve existing studio and genuine credential verification as supporting tools.

## Evidence and assumptions
Public-site observations suggest crowded discovery, fragmented registration and weak visible partnership pathways; these are hypotheses, not validated stakeholder complaints. Obtain approved initiative catalogue, brand assets, application rules, partnership service catalogue, metrics and privacy/retention requirements. Until then label fixtures and do not represent proposed services as official. No invented reach, testimonials, prices or partners.

## Phase gates (execute in order)
| Phase | Deliverable | Exit evidence |
|---|---|---|
| 0 | Baseline audit, screenshots, trust fixes, inventory | Reproducible baseline, preview honesty, sourced copy |
| 1 | Personas, journeys, sitemap, wireframes, art direction | Each page has one goal, focal point, primary CTA; mobile wireframes and token spec |
| 2 | Public shell, homepage, Explore and detail routes | Direct links, keyboard/mobile, empty/loading/error states, real content or labelled fixtures |
| 3 | Applications and Collaboration Studio | Validated persisted submissions, reference IDs, duplicate handling, consent, admin review and status |
| 4 | Living Network and impact storytelling | Useful node navigation, equivalent HTML fallback, reduced motion, approved stories |
| 5 | Integrate existing studio/passport | Regression tests, real verifier, privacy boundaries intact |
| 6 | Release qualification | Build/type/lint/test, browser screenshots, axe/manual keyboard, real DB restart persistence, security and performance checks, deployment/rollback guide |
| 7 | Submission | Live URL, walkthrough of real flows, repository, documentation and AI/technology disclosure; verify official submission requirements |

## Design specification to produce before high-fidelity implementation
One coherent editorial identity; retain existing dark cinematic strengths only where useful. Public palette and typography are provisional until brand review. Two public font families, one brand accent plus semantic colors, consistent spacing/grid/radii; no arbitrary per-page styles. One dominant immersive visual across the public journey; reuse motif, not competing scenes. Homepage sequence: value → credibility → audience pathways → opportunities → human impact → partnership → action. Navigation max five primary destinations, one primary CTA per section, three featured opportunities. Transactional screens quiet and functional. Stitch or other design tools must follow approved wireframes and tokens, not invent unrelated components. Inspect actual rendered desktop/mobile screenshots before declaring visual quality.

## Business success hypotheses and measurement
Students: find relevant programme and apply without confusion; measure discovery-to-detail and application completion. Colleges: understand programme fit and submit brief; measure qualified institutional enquiries. Companies: understand collaboration options and submit brief; measure qualified brand enquiries. Operators: publish/expire programmes and review submissions without code changes. Define baselines and targets with InteractUp; do not fabricate conversion improvements. Analytics should be consent-aware and avoid sensitive practice data.

## Release and scope decisions
Direct main commits are authorized by owner, not mandatory for untested work. No PR unless requested. Preserve rollback via commit history; never force-push. Every phase records status (planned/implemented/verified/blocked), commit, tests, evidence, limitations and next step. Do not mark done from generated code alone. Do not delete existing features until replacement or explicit documented retirement. No extra AI agents, blockchain, CRM or ornamental features without demonstrated need.

---

## Detailed baseline audit and architecture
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


## Owner update, 13 December 2026
The owner added docs/ENGINEERING_DIRECTIVES.md. Include a 375px visual check, typed contracts, service and repository separation, duplicate and concurrent write tests, recovery states and the six-part release review. Existing experiments remain unapproved for live organisational use.

## Implementation decisions · 13 December 2026

The homepage uses a light editorial composition with original illustrative artwork, with the procedural network available on /ecosystem. This avoids loading WebGL for basic discovery. The five-circle learning tool stays in /studio. The inspector is restricted to operators with an explicit debug query. Public goals use the catalogue's audience and goal tags. The seed entries accept expressions of interest only, subject to programme-owner review. New dated openings and status changes are maintained in /admin.

See [architecture](OPERATIONS.md), [design](DESIGN.md), [release review](RELEASE.md), [sources](SOURCES.md) and [demo and pilot questions](DEMO.md). The repository deliverable includes deployment instructions. A real launch and submission have separate external prerequisites.

## Lifecycle expansion follow-through

The six-phase implementation and its release constraints are tracked in [progress](PROGRESS.md#lifecycle-expansion--13-december-2026). Review [authority, delivery and recovery](LIFECYCLE.md) before enabling real organisations.

### 14 December 2026 · Audience-specific design pass

The owner requested distinct interactions across the shared public and role-specific routes. Retain the original lifecycle and role boundaries. [Design decisions](DESIGN.md), [source review](SOURCES.md) and [viewport comparisons](evidence/direction/README.md) document this pass. Public readers can inspect the distribution of published opportunities. Decisions, attendance and completion remain scoped to authorised participants and operators. No public participant aggregate or new tracking service was added.
