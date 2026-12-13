# Partnership and programme operations

Open `/workspace` after sign-in. The partner account link goes there directly. Students can follow the link from My Journey and operators from Administration. Existing recruiters and college administrators can manage their own notifications. Public exploration, speaking assessments and signed credentials retain their original boundaries.

## Authority and onboarding

1. Verify the organisation, authorised representative and purpose using independent evidence. Keep the evidence in the approved private system. Enter only an opaque record ID in InteractUp.
2. A trusted operator runs `python -m app.provision_operator --partner` with the backend environment loaded. Use an individual account and a confidential handover. The command outputs an account ID. Existing addresses cannot be promoted. Public signup still creates students.
3. A platform administrator registers a College, Company or Brand, then grants the verified account owner or member access. Membership is unique by organisation and account. Revoke before granting a different permission. Disable permanently removes the organisation from active navigation and public listings. Records stay available in storage for audit.
4. Members may submit and discuss proposals. Owners also see the roster, request changes by message, countersign an endorsed proposal, issue check-in codes and correct or approve attendance. Operators decide applications. Owners see accepted aliases and application references during delivery and after closure. Members have no participant list. Motivations and individual feedback remain restricted to operators and the submitting student.
5. To link an existing public enquiry, independently verify the contact and their authorisation to share that exact submission with the organisation. Use Link verified enquiry with the original reference and the private evidence ID. An atomic update checks kind, current status and absence of prior ownership. Contact data stays out of partner views. Legacy review history stays in MongoDB. Linking starts the mutual decision process. Closed enquiries remain historical.

## API contract

All paths below are relative to `/api/v1/life`. Writes use POST with JSON, the session cookie, matching X-CSRF-Token and permitted origin. Use GET for reads. The exact field and length constraints are in `backend/app/schemas/life.py`. Organisation IDs come from the server. Never infer membership from an email address.

| Path | Method and input | Result |
|---|---|---|
| organizations | GET or POST name, kind, verification, confirmed=true | Visible organisations or a new reference |
| {org}/members | GET or POST account, level, verification, confirmed=true | Roster or grant |
| {org}/revoke/{account}, {org}/disable | POST empty object | Revoke one membership or disable the organisation |
| {org}/link | POST reference, verification, confirmed=true | Linked enquiry |
| {org}/cases | GET or POST objective, pathway, region, audience, requirements, consent=true | Redacted case list or receipt |
| {org}/cases/{ref} | POST version and action with matching fields below | Next revision and optional QR payload |
| tickets | GET as student | Own applications, attendance and programme credentials |
| scan/{ref} | POST code as accepted student | Attendance receipt |
| certificate/{code} | Public GET by 192-bit capability | Alias, verified issuer, title and approval date |
| preferences | GET or POST email and inbox booleans | Current settings |
| alerts, read | GET alerts or POST read with empty object | Latest 100 in-app updates or mark read |
| impact | GET start, end (inclusive ISO dates), org (required for partners) | Enquiry cohort and outcomes |

Submit applications via the existing `POST /api/v1/opportunities/{slug}/applications` contract. Linked publications use reserved iu- URLs. The application deadline includes the entire UTC day. Select a later UTC session day.

| Action | Condition and payload | Outcome |
|---|---|---|
| review → endorse → approve | Operator begins review and endorses. Owner countersigns | submitted → reviewing → endorsed → approved |
| decline | Operator or owner during review or endorsement | Declined, final |
| draft → publish | Operator supplies plan with title, goal, summary, eligibility, location, deadline and starts (YYYY-MM-DDTHH:MM UTC). Draft remains editable | One linked public listing |
| accept, reject | Operator provides pending application reference as participant during publication | One decision per applicant |
| start | Operator, scheduled time reached and no pending decisions | Running |
| issue | Operator or owner during session | Rotating five-minute QR and manual code. Only a digest persists |
| correct | Operator or owner supplies participant, present and evidence note | Audited correction before completion |
| complete | Organiser supplies accepted participant with confirmed attendance | Locks evidence and creates programme credential |
| close | Operator after reviewing attendance | Locks register |
| feedback | Attendee supplies participant and rating 1–5 after closure, optional note | One response per attendee |
| message, remind | Collaboration note for the organisation or manual participant reminder by operator or owner while published or running | Timeline and notification events |

A missing session returns 401. Forbidden operations, invalid QR and inaccessible cases return 403. A stale version, duplicate or incompatible transition returns 409. Reload before deciding whether another action is needed. Invalid payloads return 422 and throttling returns 429. Use X-Request-ID for correlation.

## Storage, delivery and recovery

The React workspace loads on demand. It reuses the account, CSRF, abort, retry and form components. FastAPI routes depend on current authorisation, services apply policy and repositories perform MongoDB queries. Keep the application and its worker on the same database. Back up users, sessions, organizations, memberships, intake and delivery along with existing collections and issuer keys.

Each linked intake document contains a single-session programme, revision, timeline, applicant entries, attendance evidence, audit log and outbox. A conditional update writes the new revision and events together. A competing writer must refresh. A unique fingerprint protects initial submissions. Organisation and membership changes have separate document audits. Permission checks occur on each request. Revocation does not recall data already displayed or cancel a write already authorised.

The lifespan worker checks pending events every five seconds. A deterministic event and recipient key makes fanout resumable. A two-minute lease protects each send. The worker checks email opt-in and current membership again. Email defaults off. Export RESEND_API_KEY and INTERACTUP_MAIL_FROM in the backend process environment using a verified sender. Restart the worker after changing credentials. No frontend key is needed. Missing configuration yields unconfigured and later retry. Temporary provider errors back off for up to five attempts. Provider acceptance requires a successful response and message ID. It does not prove delivery to the recipient. Inspect failed jobs before an authorised retry, preserve their keys and respect provider deduplication limits. No bounce webhook is installed.

Impact uses MongoDB aggregation by enquiry creation date, with current linked programme outcomes. Network enquiry counts include unlinked public briefs. Applications and outcomes count only linked programmes. Active partners count distinct enabled organisations with a published or running programme. The rating is a response-weighted average. Zero denominators display counts without a percentage.

## Limits and release checks

- Single session and 250 applications per case. Measure document growth before scaling. Archive processed outbox events and audit data under an approved retention policy before approaching MongoDB's 16 MiB document limit. No automated archive runs.
- Programme verification relies on the live attendance record and a shareable link. It does not issue a signed speaking badge. Keep certificate URLs and QR fragments out of logs, analytics and screenshots. Only share credentials with trusted reviewers.
- Confirm verification, retention, consent and incident procedures before using real records. Test a staging restore and provider sandbox before enabling email. On rollback freeze writes, preserve the database and restore a compatible build. Older intake readers may reject expanded records.
