# InteractUp Nexus 3D

Privacy-first spatial learning and verifiable speaking fluency platform built as an anti-slop monorepo:

- **Frontend (`frontend/`)**: Vite + React 19 + Strict TypeScript (zero `any`) + custom CSS design tokens (`Syne`, `Plus Jakarta Sans`, `JetBrains Mono`) + low-poly procedural `@react-three/fiber` / `@react-three/drei` stage + Framer Motion (`transform`/`opacity` only) obeying the **30% Motion Rule** and `prefers-reduced-motion: reduce`.
- **Backend (`backend/`)**: FastAPI + Motor async MongoDB + Pydantic v2 strict schemas (`strict=True, extra="forbid"`) + RFC-compliant ES256 `sd-jwt` Growth Passports + `slowapi` rate limiting + HttpOnly Secure cookies + strict origin CORS.
- **E2E & Accessibility (`e2e/`)**: Playwright + `@axe-core/playwright` verifying WCAG 2.1 AA contrast, reduced-motion compliance, and zero runtime console errors.
- **CI/CD (`.github/workflows/ci.yml`)**: Automated `ruff`, `pytest`, `tsc --noEmit`, `eslint`, Vite build, and Playwright Axe-core gates on every push and PR.

## Monorepo Structure

```text
interactup-nexus-3d/
├── .github/workflows/ci.yml        # Ruff, Pytest, ESLint, TSC, Vite Build, Playwright Axe-core
├── backend/
│   ├── app/
│   │   ├── api/routes/             # /api/v1/health, /passport/*, /speaker-booth/*
│   │   ├── core/
│   │   │   ├── config.py           # Strict Pydantic v2 Settings + wildcard CORS rejection
│   │   │   └── security.py         # ES256 SD-JWT GrowthPassportAuthority + SlowAPI + HttpOnly cookies
│   │   ├── db/mongodb.py           # Motor AsyncIOMotorClient + hermetic test fallback
│   │   ├── schemas/passport.py     # Strict Pydantic v2 schemas (extra="forbid")
│   │   └── main.py                 # FastAPI app, lifespan, CORS, security headers
│   ├── tests/
│   │   └── test_sd_jwt_privacy.py  # Cryptographic selective-disclosure & security proofs
│   ├── pyproject.toml
│   ├── requirements.txt
│   └── requirements-dev.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── canvas/
│   │   │   │   └── OrbitalCircleGraph.tsx  # Interactive 5-circle 3D R3F orbital network + 2D map
│   │   │   ├── inspector/
│   │   │   │   └── JudgeInspectorDrawer.tsx # Floating live FPS, 30% motion & SD-JWT diff drawer
│   │   │   ├── passport/
│   │   │   │   └── RecruiterVerifierPortal.tsx # 3D tilt Growth Passport, Pause-on-Loss & Verifier
│   │   │   ├── speaker-booth/
│   │   │   │   └── SpeakerBooth.tsx        # 30s AI Speaker Booth (Web Audio + SSE + badge mint)
│   │   │   ├── storytelling/
│   │   │   │   ├── BlackBoxStageHero.tsx   # Scroll-scaling #090A0F stage + procedural spotlight canvas
│   │   │   │   ├── AudienceMorphShell.tsx  # WAI-ARIA 4-audience tablist (layoutId pill) & KPIs
│   │   │   │   └── SplitScrollStory.tsx    # Sticky 2-col story, letter reveal & 4 SVG artifacts
│   │   │   └── SpatialStage.tsx            # Reusable procedural R3F stage primitive
│   │   ├── data/
│   │   │   ├── audiences.ts                # Strongly typed 4-audience profiles & transformation stages
│   │   │   └── circles.ts                  # 5 orbital circle specs & spontaneous speaker topics
│   │   ├── hooks/
│   │   │   ├── useReducedMotion.ts
│   │   │   └── useBatteryAdaptiveMotion.ts
│   │   ├── lib/api.ts                      # Typed cookie-authenticated API client (zero localStorage tokens)
│   │   ├── styles/
│   │   │   ├── tokens.css                  # Custom CSS design tokens & prefers-reduced-motion
│   │   │   └── global.css
│   │   └── types/passport.ts
│   ├── vercel.json                         # Vercel SPA rewrites + security headers
│   ├── eslint.config.js
│   ├── tsconfig.app.json
│   └── vite.config.ts
├── e2e/
│   ├── playwright.config.ts                # Spins up live FastAPI + Vite preview for E2E
│   └── tests/
│       ├── accessibility.spec.ts
│       ├── speaker-booth.spec.ts
│       └── recruiter-verifier.spec.ts
└── render.yaml                             # Render FastAPI blueprint service config
```

## Quick Start

### 1. Backend (FastAPI + SD-JWT)

```powershell
cd backend
.\.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

Run cryptographic privacy tests and linter:

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
.\.venv\Scripts\ruff.exe check app tests
```

### 2. Frontend (Vite + React Three Fiber)

```powershell
cd frontend
npm run dev
```

Verify strict types, lint, and production bundle:

```powershell
cd frontend
npm run typecheck
npm run lint
npm run build
```

### 3. E2E & Accessibility (Playwright + Axe-core)

```powershell
cd e2e
npm install
npx playwright install chromium
npm test
```

## Production Deployment (Vercel + Render)

### 1. Backend on Render (`render.yaml`)

1. Push this repository to GitHub and create a new **Blueprint** service in Render pointing at the repo root (`render.yaml` is auto-detected).
2. Configure the secret environment variables in Render Dashboard:
   - `MONGODB_URI`: your MongoDB Atlas SRV connection string. Required when `ENVIRONMENT=production`; the service rejects in-memory fallback in production.
   - `CORS_ORIGINS`: your deployed Vercel frontend origin (e.g. `https://interactup-nexus-3d.vercel.app`) — wildcard `*` is rejected by Pydantic config validation.
   - `PUBLIC_FRONTEND_URL`: your deployed Vercel frontend URL.
   - `SD_JWT_ISSUER`: your Render backend base URL (e.g. `https://interactup-nexus-api.onrender.com`).
   - `SD_JWT_ISSUER_JWK_JSON` *(recommended for persistent multi-deploy verification)*: static P-256 EC JWK JSON generated via `python -c "from jwcrypto import jwk; print(jwk.JWK.generate(kty='EC', crv='P-256').export())"`.
3. Verify readiness at `https://<your-render-service>.onrender.com/api/v1/health`.

### 2. Frontend on Vercel (`frontend/vercel.json`)

1. Import the GitHub repository in Vercel and set **Root Directory** to `frontend`.
2. Add the environment variable:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`
3. Deploy — `frontend/vercel.json` automatically configures SPA rewrites and strict security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: microphone=(self)`).


### Trust and credential provenance

In production and development, transcript-only guided practice and browser-provided transcripts
without independent server transcription are **practice only**; they do not qualify for a
verified streak, achievement, or speaker badge. A real credential needs uploaded audio
processed through configured OpenAI Whisper or Deepgram STT, with an audio SHA-256 digest.
`ENVIRONMENT=test` retains deterministic guided transcripts only for regression tests;
these are not evidence of authentic speaking ability.

The homepage Growth Passport card is illustrative and never declares a signature check
successful. The live recruiter verifier performs actual signature and revocation checks.
