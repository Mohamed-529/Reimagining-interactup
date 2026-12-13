# InteractUp — Mandatory Agent Rules

Read this file and docs/MASTER_PLAN.md before planning, editing or committing. These are project-wide rules for humans and coding agents. Follow higher-priority user instructions; record any explicit scope changes in the master plan.

## 1. North star — three independent gates
Exceptional creativity, exceptional quality, exceptional real-world potential. All three must pass; no averaging away a weakness. Every feature must identify audience, observed need or labelled hypothesis, business outcome, primary interaction, implementation and verification. No prize guarantees or invented scores. Prefer fewer complete experiences over many demos.

## 2. Evidence before decisions
Inspect current source, routes, tests, dependencies, git status and existing design before editing. Distinguish observed facts, assumptions, proposals and verified results. Do not invent statistics, partnerships, testimonials, live availability or claims of official integration. Use approved assets and content, document source/date/permission; label demo fixtures clearly. Never show verification or success without actual backend confirmation. Report blockers rather than silently substituting mock logic.

## 3. Design discipline
One coherent art direction, one design system, one dominant visual focus and primary action per page/section. Use existing tokens or intentionally migrate them; no random mixing of registries, typography, gradients, glass, shadows or animation styles. Public UI: max two font families, one primary accent plus semantic colors, consistent grid and spacing; max five primary nav destinations. One signature immersive network with useful navigation and equivalent accessible HTML/2D route. No scroll hijacking, autoplay audio, decorative telemetry or forced login for browsing. Use progressive disclosure, clear labels, real content hierarchy, mobile-first layout and visible focus. Design wireframes and component states before high fidelity. Inspect actual rendered screenshots at 360, 768 and 1440px (or equivalent); test keyboard, touch, reduced motion and no WebGL. No claim of visual excellence without inspection. Target WCAG 2.2 AA; contrast 4.5:1 for normal text, 3:1 for large text and applicable non-text UI; prefer 44px touch targets.

## 4. Engineering and business logic
Preserve working auth, privacy, tenant isolation, signed credentials and tests. Validate all inputs server-side, enforce authorization and CSRF where applicable, rate-limit public submissions, use safe error messages and never expose secrets. Persist real submissions; define status transitions, duplicate/idempotency behavior, loading/empty/error/success states and auditability. Never treat localStorage or in-memory fallback as production persistence. Minimize personal data, consent and retention; no sensitive data in logs. Keep dependencies justified, licensed and pinned; no unnecessary frameworks or AI calls. Preserve direct links and existing verifier URLs; implement 404 and back/forward navigation. Public content should be maintainable without redeployment.

## 5. Change control and verification
Owner authorizes direct main commits, not unverified releases. No PR unless requested. Read current file SHA before writes; never force-push, overwrite unrelated work or delete tests to pass. Refactor incrementally; document rationale, replacement and rollback before deleting features. Before each application-code push run relevant typecheck, lint, build and tests, plus browser and API checks for changed flows. If environment prevents validation, do not push unverified application code; report blocker. Documentation-only commits may be pushed after content review. After push verify commit and CI when available; report actual status. Do not claim tests run unless executed or clearly attributed to historical CI. No fabricated screenshots, performance numbers or test counts. Target representative Lighthouse >=90 and field Web Vitals LCP <=2.5s, INP <=200ms, CLS <=0.1 at p75; distinguish lab from field. Test production-like DB persistence and security before deployment claims.

## 6. Work protocol
For each task: read rules/plan → inspect baseline → identify smallest valuable change → specify acceptance tests → implement → verify → review diff → commit → report evidence and limitations → update plan status. If an important decision conflicts with the plan, stop and document the tradeoff; ask owner when it changes product scope, brand, privacy or irreversible data behavior. Do not expand scope to chase novelty. Never promise background work or guaranteed outcomes. Keep documentation aligned with actual implementation.

## 7. Existing engineering and anti-slop invariants (retained)

## UI Craft & Component Sourcing

- **Zero AI Slop:** Never generate cliché purple-blue default gradients, decorative bouncing widgets, or unstyled boilerplate layouts.
- **Use Curated Registries:** Before building complex UI primitives, kinetic typography, bento layouts, charts, data tables, or scroll effects from scratch, activate the workspace skill `.agents/skills/anti-slop-ui-registry/SKILL.md` to route to the appropriate open-source repository:
  - Core forms/modals/primitives -> Shadcn UI / Radix UI / Base UI
  - SaaS beams/bento/globe/marquee -> Magic UI (`@magicui`)
  - 3D perspective/spotlight/scroll showpieces -> Aceternity UI (`@aceternity`)
  - Kinetic text/cursors/micro-animations -> React Bits (`@react-bits`, use `-TS-CSS` in zero-Tailwind repos)
  - Analytics/charts -> Tremor / Recharts
  - Tables/virtual grids -> TanStack Table / RevoGrid React
  - Physics/scroll -> Motion (`framer-motion`), Lenis, GSAP
  - 3D/motion graphics -> React Three Fiber + Drei, Opus Motion Library
- **Respect Project Styling Stack:** `frontend/` currently uses custom CSS design tokens (`src/styles/tokens.css`, `src/styles/global.css`) without Tailwind CSS. When pulling Tailwind-based registry components, either select `-TS-CSS` / headless variants or translate styles cleanly to existing CSS tokens instead of introducing clashing utility stacks silently.

## Non-Negotiable Engineering Invariants

- **Strict TypeScript:** Enforce `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, and **zero `any`**.
- **GPU-Composited Motion & 30% Motion Rule:** Animate only `transform` and `opacity`; guard all continuous loops with `useReducedMotion`, `useBatteryAdaptiveMotion`, and viewport `IntersectionObserver` pausing.
- **Accessibility:** Maintain WCAG 2.1 AA contrast (`>= 4.5:1`), WAI-ARIA keyboard navigation, and zero `@axe-core/playwright` violations.
- **Privacy & Security:** Never expose `private_demerit_points`, `private_demerit_notes`, or `private_email` in browser API responses, public SD-JWT presentations, or server logs.


## 8. Owner engineering directives
Read and apply [docs/ENGINEERING_DIRECTIVES.md](docs/ENGINEERING_DIRECTIVES.md) before implementation. Keep new domain contracts in schemas and TypeScript types, MongoDB operations in repositories, policy in services and React orchestration in hooks. Preserve security regressions when modernising existing modules.
