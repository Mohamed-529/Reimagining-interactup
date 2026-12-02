---
name: anti-slop-ui-registry
description: >-
  Use this skill whenever designing, upgrading, or adding React UI components, hero sections,
  micro-interactions, kinetic typography, charts, enterprise data tables, smooth scroll physics,
  or 3D/motion graphics. Prevents generic AI-slop UI by routing each UI need to vetted
  open-source GitHub repositories and shadcn-compatible CLI registries (Shadcn UI, Base UI,
  Radix UI, Magic UI, Aceternity UI, React Bits, Tremor, Recharts, TanStack Table, RevoGrid,
  Motion, Lenis, GSAP, React Three Fiber, and Opus Motion Library).
---

# Anti-Slop UI Registry Skill

Fetch proven, design-engineer-grade open-source React components instead of hand-generating
generic gradients, clumsy layouts, or untested custom widgets. Inspired by the upstream
[CreativesLibrary/Components](https://github.com/CreativesLibrary/Components) routing pattern.

## 1. Category-to-Repository Routing Table

Always select the smallest, highest-craft source for the requested UI capability:

| UI Requirement | Primary Repo / Registry | Install / Fetch Pattern |
| :--- | :--- | :--- |
| Core buttons, modals, tabs, forms, dialogs, toasts | **Shadcn UI** (`shadcn-ui/ui`) | `npx shadcn@latest add button dialog tabs` |
| Unstyled accessible complex primitives (popovers, sliders, dialogs) | **Base UI** (`mui/base-ui`) / **Radix UI** (`radix-ui/primitives`) | `npm i @base-ui-components/react` or `npm i radix-ui` |
| SaaS bento grids, animated beams, globes, marquees, shimmer buttons, docks | **Magic UI** (`magicuidesign/magicui`) | `npx shadcn@latest add @magicui/<name>` |
| 3D perspective cards, Macbook scroll, spotlight hover, wavy backgrounds | **Aceternity UI** (`ui.aceternity.com`) | `npx shadcn@latest add @aceternity/<name>` |
| Split-text reveals, kinetic typography, magnetic buttons, custom cursors | **React Bits** (`DavidHDev/react-bits`) | `npx shadcn@latest add @react-bits/<Name>-TS-TW` (or `-TS-CSS` for vanilla CSS repos) |
| Minimalist KPI cards, sparklines, progress circles, dashboard charts | **Tremor** (`tremorlabs/tremor`) | `npx @tremor/cli@latest init` or `npm i @tremor/react` |
| Deeply customized composable SVG charts (line, radar, composed) | **Recharts** (`recharts/recharts`) | `npm i recharts` |
| Headless sorting, filtering, pagination, row selection tables | **TanStack Table** (`TanStack/table`) | `npm i @tanstack/react-table` |
| High-volume virtualized Excel-like data grids (millions of rows) | **RevoGrid React** (`revolist/react-datagrid`) | `npm i @revolist/react-datagrid` |
| Spring physics, gestures, `useScroll`, `useTransform`, `layoutId` | **Motion** (`motiondivision/motion`) | `npm i motion` (or existing `framer-motion`) |
| Silky inertia scrolling synced with Motion / GSAP | **Lenis** (`darkroomengineering/lenis`) | `npm i lenis` |
| Complex timeline choreography & `ScrollTrigger` pinning | **GSAP** (`greensock/GSAP`) | `npm i gsap` |
| Procedural 3D WebGL scenes, shaders, interactive canvases | **React Three Fiber + Drei** (`pmndrs/react-three-fiber`, `pmndrs/drei`) | `npm i three @react-three/fiber @react-three/drei` |
| Remotion / React motion graphics templates (titles, charts, transitions) | **Opus Motion Library** (`GovinduSasanka/opus-motion-library`) | Reference upstream templates from GitHub |

For full registry URLs, `components.json` setup, and package details, read
[references/registries.md](./references/registries.md).

## 2. Pre-Fetch Compatibility Check (Mandatory)

Before running any `npx shadcn@latest add ...` command:

1. **Check the target project's styling stack** (`package.json` and `components.json`):
   - **Tailwind + Shadcn project**: Use `@magicui/*`, `@aceternity/*`, `@react-bits/*-TS-TW`, and Shadcn/Tremor directly. Ensure [components.registries.json](./resources/components.registries.json) registries are mapped in `components.json`.
   - **Custom CSS / Zero-Tailwind project** (such as `interactup-nexus-3d/frontend`):
     - Prefer **React Bits `-TS-CSS`** variants, headless primitives (**Radix UI**, **Base UI**, **TanStack Table**), **Recharts**, **Motion**, **Lenis**, **GSAP**, and **React Three Fiber / Drei**.
     - Do **not** blindly inject Tailwind utility classes into a pure-CSS repo without either translating styles to the project's CSS custom-property tokens or confirming with the user before introducing Tailwind CSS.
2. **Enforce Strict TypeScript (`0 any`)**: After fetching any registry component, audit the added file and replace any loose `any` types or untyped props with strict TypeScript types.

## 3. Non-Negotiable Anti-Slop & Quality Gates

Every component fetched or customized with this skill must pass all 5 gates:

1. **Zero AI-Slop Aesthetics**: No cliché purple-blue default gradients, excessive drop-shadow cards, or gratuitous bouncing icons. Adapt fetched components to the project's own typography and color tokens.
2. **GPU-Composited Motion Only**: Animate only `transform` and `opacity`. Never animate `width`, `height`, `top`, `left`, or layout-thrashing properties on scroll.
3. **30% Motion Rule & Reduced Motion**: Reserve motion for high-signal interactive/focal zones. Honor `@media (prefers-reduced-motion: reduce)` and battery/low-power fallbacks (`frameloop="demand"` for R3F, disabled inertia for Lenis, static text for kinetic reveals).
4. **WCAG 2.1 AA Accessibility**: Verify keyboard navigation (focus rings, Escape to close dialogs, WAI-ARIA tabs/roles) and `>= 4.5:1` contrast via Playwright + `@axe-core/playwright`.
5. **Post-Install Verification**: Always run `npm run typecheck`, `npm run lint`, `npm run build`, and relevant E2E/accessibility tests after adding any component.
