# InteractUp NEXUS — The Living Network

> **Where potential meets opportunity.**

A reimagined student-growth platform connecting discovery, institutional collaboration, programme delivery and verifiable achievement in one experience.

[**Explore the live website**](https://reimagining-interactup.vercel.app/) · [**Watch the final walkthrough**](https://drive.google.com/file/d/17b52ew-o1fVnqAlICFrpnPFS4DBiIIMh/view?usp=sharing) · [API health](https://interactup-nexus-api.onrender.com/api/v1/health) · [Visual evidence](docs/evidence/final-submission/README.md)

![Final redesigned homepage](docs/evidence/final-submission/photos/home1440.webp)

## Why NEXUS?

Finding an opportunity is only the beginning. Students need a clear next step, institutions need coordinated delivery, and achievements need trustworthy evidence. NEXUS connects these activities rather than treating them as disconnected pages.

| Persona | Experience |
| --- | --- |
| Visitor | Explore opportunities and verify shared credentials without signing in |
| Student | Apply, track decisions, attend programmes and build a Growth Passport |
| College | Propose programmes, coordinate delivery and inspect scoped outcomes |
| Company | Sponsor or propose industry experiences and manage delivery |
| Administrator | Review proposals, publish programmes, decide applications and monitor outcomes |

College and company use organisation-scoped partner accounts; the visitor remains anonymous.

## From discovery to verified growth

```mermaid
flowchart LR
  A[Partner proposal] --> B[Review and approval]
  B --> C[Published programme]
  C --> D[Student application]
  D --> E[Acceptance]
  E --> F[Attendance and completion]
  F --> G[Feedback and outcomes]
  F --> H[Programme completion verification]
```

- **Living ecosystem:** goal-based discovery with accessible 2D and optional interactive 3D views.
- **Speaking Studio:** guided communication practice; verified audio evidence requires independent server transcription.
- **Growth Passport:** signed selective-disclosure credentials with public verification and revocation.
- **Institutional workspace:** organisation-scoped permissions, programme lifecycle and outcome analytics.

## Visual transformation

| Official public homepage — before | NEXUS — after |
| --- | --- |
| ![Official homepage](docs/evidence/final-submission/photos/official-0.webp) | ![Redesigned homepage](docs/evidence/final-submission/photos/home1440.webp) |

Official public captures dated 14 December 2026; private official functionality was outside the comparison. See the [complete comparison and persona evidence](docs/evidence/final-submission/README.md).

| Interactive ecosystem | Student journey |
| --- | --- |
| ![3D ecosystem](docs/evidence/final-submission/photos/current-ecosystem-3d.webp) | ![Student workspace](docs/evidence/final-submission/photos/student1440.webp) |
| **College delivery** | **Credential verification** |
| ![Attendance register](docs/evidence/final-submission/photos/college-register.webp) | ![Verified credential](docs/evidence/final-submission/photos/current-verify-verified.webp) |

## Engineering and impact

React, TypeScript, Vite, Three.js, FastAPI, Python and MongoDB; Vercel frontend and Render API. Role-based access, organisation boundaries, atomic lifecycle transitions and credential verification support the trust model.

[Responsive captures and performance evidence](docs/evidence/direction/README.md) · [Lifecycle contract](docs/LIFECYCLE.md) · [Operations](docs/OPERATIONS.md)

Measure programme impact using actual recorded outcomes, not invented adoption figures. Example: attendance rate = attended accepted participants / accepted participants × 100, when the denominator is nonzero. This is an illustrative KPI definition, not a reported production result.

**Business opportunity:** institutional subscriptions, industry-sponsored programmes and organisation-level analytics are proposed models. Validate demand through a consented campus pilot measuring application conversion, attendance and feedback before expanding. No existing revenue or adoption is claimed.

## Developer resources

[Partner workspace, onboarding and lifecycle API](docs/LIFECYCLE.md)

[Visual tour](docs/RELEASE.md) · [Design](docs/DESIGN.md) · [Architecture and operations](docs/OPERATIONS.md) · [Demo script](docs/DEMO.md) · [Progress](docs/PROGRESS.md) · [Sources and permissions](docs/SOURCES.md)

## Run locally

Use Node 22+, Python 3.12 and a running local MongoDB 7. Use a dedicated development database. From the repository root in a POSIX shell, run the following in one terminal.

```sh
cd backend
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
export ENVIRONMENT=development ALLOW_IN_MEMORY_FALLBACK=false COOKIE_SECURE=false
export MONGODB_URI=mongodb://127.0.0.1:27017 MONGODB_DB_NAME=interactup_dev
export SESSION_SECRET="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')"
export ALLOWED_ORIGINS=http://localhost:5173 PUBLIC_FRONTEND_URL=http://localhost:5173
python -m uvicorn app.main:app --port 8000 --no-access-log
```

For a reusable local configuration, put equivalent values in an untracked backend/.env. Keep the same session secret across restarts. The development signing key is ephemeral unless configured. To create a separate operator for a private demo, run `python -m app.provision_operator` in that backend environment before starting the server. Never run against an unapproved database.

In another terminal, run `npm --prefix frontend ci` and `npm --prefix frontend run dev`. Open [localhost:5173](http://localhost:5173). Vite proxies /api. The default directory contains editorial examples from public sources. Current openings, brand and operations need InteractUp approval. This platform has no automatic integration with InteractUp's other forms.

## Reproduce checks

Use an isolated test MongoDB server. The browser suite creates its own random database and operator, starts FastAPI on 8126 and serves the compiled frontend on 4173. Leave those ports free. Use the same Node and Python tools as above.

```sh
export TEST_MONGODB_URI=mongodb://127.0.0.1:27017
(cd backend && .venv/bin/ruff check app tests && .venv/bin/ruff format --check app tests && .venv/bin/pytest)
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
(cd e2e && npm ci && npx playwright install --with-deps chromium && npm run typecheck && npm test)
```

## Trust and credentials

Guided practice alone does not qualify for a verified streak, achievement or speaker badge outside test mode. Audio evidence requires independent server transcription with a configured provider and an audio SHA-256 digest. Tests use isolated deterministic fixtures. The Studio preview is labelled and separate from signature, expiry and revocation checks at /verify. Never publish a presentation token in a screenshot, issue or log.
