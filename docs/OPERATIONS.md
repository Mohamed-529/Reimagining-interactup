# Architecture and deployment

## How a request travels

The Vite entry contains the public shell, homepage and account dialog. Native document links support direct entry, refresh, new tabs and browser history. useRoutePath sets titles and descriptions on the client. A missing route gets recovery navigation, and the API returns HTTP 404 for missing or expired opportunities. The static SPA rewrite can serve that view with HTTP 200. Crawlers needing server-generated metadata or hard 404s require edge routing or prerendering.

| Surface | Action | API under /api/v1 | Authority |
|---|---|---|---|
| /, /explore, /ecosystem | Browse published, unexpired records | GET /opportunities | Public |
| /explore/:slug | Read eligibility and intake terms | GET /opportunities/:slug | Public |
| /explore/:slug | Apply or register interest | POST /opportunities/:slug/applications | Student session and CSRF |
| /account/applications | See references, titles and status history | GET /me/applications | Session owner and college scope |
| /partners | Send programme brief, contact and consent | POST /enquiries | Public, origin check, honeypot and throttle |
| /admin | List, create and update programmes | GET and POST /admin/opportunities | Platform admin, CSRF on write |
| /admin | Review paginated applications and enquiries | GET /admin/intake, PATCH /admin/intake/:reference | Platform admin, CSRF on write |
| /impact | Read past project and peer-learning accounts | Editorial copy with sources | Public |
| /studio, /verify | Practise, manage or verify credentials | Existing student, speaker-booth and passport APIs | Per-operation authorisation, public presentation check |

The public map defaults to operable HTML. Capable desktops can request a lazy WebGL scene with instanced nodes, bounded pixel density, on-demand frames and DOM controls. Selection stays above the renderer. Reduced motion, power limits, context loss and rendering failures leave the same destination links. Studio has its own lazy circle scene and keyboard controls.

TypeScript contracts live in frontend/src/network/types.ts. Hooks own session state, filters, form state and abortable requests. Reads retry transient failures twice with backoff. Writes wait for confirmation. A browser abort cannot undo a completed server write. Check the queue or My Journey after a timeout. Repeating the same submission produces a conflict rather than a second record.

FastAPI routes map HTTP, rate limits, roles and CSRF to Pydantic contracts. app/services/network.py controls eligibility, references, status transitions and duplicate identity. app/repositories/network.py owns MongoDB projections and mutations. No network submission uses the legacy memory store. Network handlers emit request IDs and structured event metadata without payloads. Configure the app.network logger at INFO in the process logger to collect them. Suppress request bodies, URL queries, cookies and authorisation headers at the edge too.

## Operating the catalogue

1. Provision a fresh, individually assigned operator via `python -m app.provision_operator` in a trusted backend terminal using the target deployment environment. Verify the operator's identity out of band first. The command requires MongoDB, prompts privately for a password, uses Argon2id and refuses existing addresses. No public role selector or default admin password. Revoke access and invalidate active sessions through trusted database administration on offboarding.
2. On startup, unique indexes and a single ordered batch of insert-only upserts initialise eight entries. Editing or expiring an entry survives restart. Use /admin → Opportunities, check details with the programme owner, then save draft, publish or expire. Retire records by expiration. A removed seed would be inserted again. The featured area uses the first three public records in insertion order.
3. Use information for reading, interest for unconfirmed participation and application for a real dated intake. Deadlines include the full UTC date. A professional-only listing routes to the organiser. Detailed eligibility still needs human review. Each new round requires a new slug. Version checks reject stale edits and stale application forms. Intake records snapshot the listing title, mode and version as read on submission. A simultaneous publication change and application insert span two documents and have no transactional cutoff guarantee.
4. A unique fingerprint prevents duplicate submissions for a user and slug, or for the same normalised enquiry. Each insert also records initial state and consent time. Reviews conditionally update the expected prior state and append the audit event in one document write. Only a reference confirmed by the backend is displayed.
5. Enquiries move from submitted to reviewing, then contacted or closed. Contacted can move to closed. Applications move from submitted to reviewing, then accepted or declined. Review the newest 25 at a time and page back for earlier cases. Follow up manually using the contact provided. Students check My Journey. Participant updates follow notification preferences. Public enquiry contacts need manual follow-up.

## Deploy to staging first

- Back up MongoDB, test restoration in isolation, and create a separate database user scoped to the intended database with collection and index creation rights. Require TLS, a restricted network allowlist and encryption at rest. Validate existing indexes before rollout. Do not point CI or the Playwright fixture at a hosted production database.
- Build backend/ on Python 3.12 with `pip install -r requirements.txt`. Run `uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --no-access-log`. Render's render.yaml is a template with example domains and auto-deployment enabled. Review domains and deployment triggers before linking a service. Use a single worker until shared or gateway throttling is configured. Trust forwarded IPs only from your own reverse proxy.
- Set ENVIRONMENT=production, ALLOW_IN_MEMORY_FALLBACK=false, MONGODB_URI, MONGODB_DB_NAME, SESSION_SECRET (at least 32 random characters), COOKIE_SECURE=true, COOKIE_SAMESITE=lax for a same-origin proxy, ALLOWED_ORIGINS (exact comma-separated HTTPS origins), PUBLIC_FRONTEND_URL and SD_JWT_ISSUER. CORS_ORIGINS is a supported alias. Store secrets in the provider vault. Generate a persistent ES256 P-256 private JWK once with jwcrypto and put the exported private JSON in SD_JWT_ISSUER_JWK_JSON. Protect backups of that key. Plan verification of outstanding credentials before any rotation.
- Build frontend/ with Node 22, `npm ci && npm run build`, serve dist/ over TLS. Prefer one origin, leaving VITE_API_BASE_URL empty. Route /api/v1/* to the API before the SPA fallback. Preserve cookies, disable proxy buffering for event streams, allow the configured upload size and timeouts, and disable caching on private responses. Serve real assets directly and rewrite application routes to /index.html. Keep source maps private if operational policy requires it.
- For Vercel frontend/ with the supplied SPA rewrites and a separate API, set VITE_API_BASE_URL to your verified HTTPS API origin without a trailing slash before building. Use same-site custom domains. Unrelated sites require SameSite=None and Secure and can still fail where third-party cookies are blocked. Check session bootstrap and CSRF from a new tab. Never place an API secret in a VITE variable.
- Configure STT_PROVIDER and the corresponding OPENAI_API_KEY or DEEPGRAM_API_KEY server-side only after approving provider access to audio. Test a consented recording, safe outage handling, minting, sharing and revocation. With no provider, guided practice remains available. Deterministic test transcripts are confined to test mode.
- Confirm /api/v1/health reports production, mongodb_connected true and storage_backend mongodb-motor. Check anonymous discovery, admin denial, application, both partner paths, actual receipt, audit history, reload and restart. Securely test restored data, such as one enquiry reference and status, after a backup restore. Validate on physical phones and assistive technology before wider rollout.

## Privacy, rollout and recovery

The operator sees submitted contact details or the applicant's display alias and response. A student sees their own safe history. Never include practice data in marketing analytics. Restrict access to case references and logs. Query-based presentation URLs are sensitive even with no-referrer. Redact them from ingress and monitoring. Before accepting real personal data, assign an owner, approve notices, retention, deletion, minors' consent and a contact process. Schedule and audit erasure including backups per that decision. No automatic retention period was inferred.

Watch API availability, 429 and 5xx rates, latency, intake backlog and backup health. If a rollout fails, suspend intake at the gateway, retain the database and audit records, restore the last compatible application builds and verify health and existing credentials. The pre-redesign code at 680a1d9 cannot process the new queues. Preserve them for forward recovery. Roll back by a reviewed revert or deployment selection, never by rewriting shared history or dropping collections.

## Deploy the lifecycle workspace

Follow [partner operations and API contracts](LIFECYCLE.md) before provisioning accounts. Install the pinned Segno QR encoder from requirements.txt. Confirm startup builds indexes before accepting writes. Set PUBLIC_FRONTEND_URL to the externally reachable HTTPS origin for scan links. Inject optional mail settings directly into the worker process environment. Disable access logging on certificate endpoints. Verify QR expiry, case revisions and worker leases across a restart. Restore database, signing key and session secret together.
