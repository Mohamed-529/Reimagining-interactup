# Lifecycle expansion — Phase 1 authorization contract

Implementation and test references are in [partner operations](LIFECYCLE.md), backend/tests/test_life.py and e2e/tests/lifecycle.spec.ts. Real onboarding requires owner approval.

## Baseline
core/auth.py recognizes student, college_admin, recruiter, platform_admin. Public registration always creates student accounts. Network routes restrict editorial and intake operations to platform_admin; public enquiries have no authenticated ownership. Preserve all existing boundaries.

## Target
Add partner as a fifth authenticated role. College, Company and Brand are organization types, not global roles. Keep public browsing and anonymous enquiry submission. Do not broaden college_admin or recruiter access. Platform administrators receive no new access to private speaking data.

## Data and authority
Organizations have immutable server-generated IDs, type, name and approval status. Memberships bind user ID to organization ID with owner/member permissions and active/revoked state; unique compound index. Membership is checked from persistent storage on every protected request, never trusted from browser claims. Partner reads filter by authorized organization ID in the database query. Owner may request member changes; platform administrator verifies and authorizes provisioning until a secure invitation workflow exists. No public role selector, domain-based automatic membership, or self-assigned privileges. Preserve existing sessions, Argon2id, CSRF, origin checks, rate limits and student tenant scope. Revoked membership denies subsequent requests even with an existing session.

## Enquiry ownership
Authenticated partner submissions require active membership and server-derived organization identity; reject mismatched IDs and types. Anonymous submissions remain unowned. Do not attach historical enquiries based solely on matching email, organization name or reference. Require verified contact and explicit operator approval with audit record before linking. No destructive migration. Existing public receipts remain valid but are not access tokens.

## API and UI contract
Implement typed role contracts consistently in backend auth/schema/storage and frontend auth types. Add persistent organization/membership repository and authorization service. Add authenticated read-only membership and organization enquiry endpoints with minimal response fields. Add trusted provisioning and revocation path; no default passwords. Account navigation must show only permitted destinations, with direct URL denial and accessible loading/error/empty states. Full partner dashboard belongs to expansion phase 2. Programme conversion, attendance, completion, notifications and analytics are later phases.

## Acceptance tests
- Existing student registration/login/logout and all four legacy roles regressions pass.
- Partner login and session bootstrap work; public registration cannot select partner/admin.
- Partner A cannot list/read/mutate organization B records, including guessed references.
- Revoked/disabled membership and organization deny access; no stale-session bypass.
- Guest remains able to browse and submit enquiries; anonymous reference does not authorize private reads.
- Student/college_admin/recruiter cannot access partner or platform administration APIs.
- Partner cannot publish, review applicants, approve own collaboration or access private student data.
- CSRF, origin, rate limit, invalid input, duplicate membership and concurrent provisioning tests.
- Real MongoDB restart persistence and backward-compatible migration checks.
- Strict TypeScript, ESLint, Ruff, Pytest, production build, Playwright/Axe and responsive review.

## Open business decisions
Organization verification procedure, authorized owner/member delegation, legacy enquiry claim process and retention policy require InteractUp approval before real data onboarding. Conservative default is operator-controlled provisioning, no automatic claim. No production readiness claim until tested and approved.
