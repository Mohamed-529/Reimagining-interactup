# InteractUp · The Living Network

A visitor can find a programme by goal without signing in. A student can submit an expression of interest or apply to a dated opening and track the decision. A college or company can propose a collaboration. Operators can publish opportunities and review both queues in the browser. Speaking Studio and Growth Passport remain available as member tools.

[Partner workspace, onboarding and lifecycle API](docs/LIFECYCLE.md)

[Visual tour](docs/RELEASE.md) · [Design](docs/DESIGN.md) · [Architecture and operations](docs/OPERATIONS.md) · [Demo script](docs/DEMO.md) · [Progress](docs/PROGRESS.md) · [Sources and permissions](docs/SOURCES.md)

![Redesigned InteractUp desktop homepage](docs/evidence/home-1440.webp)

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
