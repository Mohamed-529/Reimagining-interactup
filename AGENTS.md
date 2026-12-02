# InteractUp Nexus 3D — Agent Engineering & Anti-Slop UI Rules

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
