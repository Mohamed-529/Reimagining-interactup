# Curated Anti-Slop Open-Source React UI Registries

Complete repository directory, shadcn registry endpoints, and CLI install commands referenced by
the `anti-slop-ui-registry` skill.

---

## Multi-Registry `components.json` Mapping

For Tailwind + Shadcn projects, register community registries in `components.json` (template also
available at [../resources/components.registries.json](../resources/components.registries.json)):

```json
{
  "registries": {
    "@magicui": "https://magicui.design/r/{name}.json",
    "@aceternity": "https://ui.aceternity.com/registry/{name}.json",
    "@react-bits": "https://reactbits.dev/r/{name}.json"
  }
}
```

Upstream routing skill reference:
- **CreativesLibrary/Components**: `https://github.com/CreativesLibrary/Components`

---

## 1. Core UI Elements & Accessible Primitives

- **Shadcn UI** — `https://github.com/shadcn-ui/ui`
  - **Best for:** Buttons, Modals/Dialogs, Dropdowns, Tabs, Accordions, Forms, Toasts.
  - **Why anti-slop:** Copies editable component source into your codebase so styles stay locked to your design tokens.
  - **CLI:**
    ```bash
    npx shadcn@latest init
    npx shadcn@latest add button dialog tabs accordion form
    ```
- **Base UI** — `https://github.com/mui/base-ui`
  - **Best for:** Unstyled, accessible complex primitives (dialogs, popovers, sliders, menus).
  - **Install:** `npm install @base-ui-components/react`
- **Radix UI Primitives** — `https://github.com/radix-ui/primitives`
  - **Best for:** Battle-tested WAI-ARIA unstyled primitives (works with both Tailwind and custom CSS tokens).
  - **Install:** `npm install radix-ui`

---

## 2. Micro-Interactions, Hero Sections & Showpiece Effects

- **Magic UI** — `https://github.com/magicuidesign/magicui` (`https://magicui.design`)
  - **Best for:** SaaS & AI startup polish — Animated Beams, Bento Grids, WebGL Globes, Marquees, Shimmer Buttons, Dock menus.
  - **Registry URL:** `https://magicui.design/r/{name}.json`
  - **CLI:**
    ```bash
    npx shadcn@latest add @magicui/bento-grid
    npx shadcn@latest add @magicui/animated-beam
    npx shadcn@latest add @magicui/marquee
    ```
- **Aceternity UI** — `https://ui.aceternity.com`
  - **Best for:** High-impact visuals — 3D Perspective Cards, Macbook Scroll, Spotlight Hover Cards, Text Generate Effects, Wavy Backgrounds.
  - **Registry URL:** `https://ui.aceternity.com/registry/{name}.json`
  - **CLI:**
    ```bash
    npx shadcn@latest add @aceternity/3d-card
    npx shadcn@latest add https://ui.aceternity.com/registry/spotlight-new.json
    ```
- **React Bits** — `https://github.com/DavidHDev/react-bits` (`https://reactbits.dev`)
  - **Best for:** 200+ creative animations — Split-Text reveals, kinetic typography, magnetic buttons, pixel transitions, custom cursors.
  - **Registry URL:** `https://reactbits.dev/r/{name}.json`
  - **Variant Suffixes:**
    - `-TS-TW`: TypeScript + Tailwind CSS
    - `-TS-CSS`: TypeScript + Vanilla CSS *(ideal for zero-Tailwind projects)*
  - **CLI:**
    ```bash
    npx shadcn@latest add @react-bits/SplitText-TS-TW
    npx shadcn@latest add @react-bits/SplitText-TS-CSS
    ```

---

## 3. Charts, Dashboards & Data Visualization

- **Tremor** — `https://github.com/tremorlabs/tremor` (`https://tremor.so`)
  - **Best for:** Minimalist dashboard UI — Area charts, Bar lists, Sparklines, KPI cards, Progress circles.
  - **CLI / Install:** `npx @tremor/cli@latest init` or `npm install @tremor/react`
- **Recharts** — `https://github.com/recharts/recharts` (`https://recharts.github.io`)
  - **Best for:** Deeply customizable composable SVG charts (Line, Radar, Composed charts, custom tooltips).
  - **Install:** `npm install recharts`

---

## 4. Tables & Enterprise Data Grids

- **TanStack Table** — `https://github.com/TanStack/table`
  - **Best for:** Headless sorting, filtering, pagination, and row selection (pairs cleanly with Shadcn Data Table or custom CSS tables).
  - **Install:** `npm install @tanstack/react-table`
- **RevoGrid React** — `https://github.com/revolist/react-datagrid`
  - **Best for:** High-performance Excel-like virtualized data grids handling millions of rows smoothly.
  - **Install:** `npm install @revolist/react-datagrid`

---

## 5. Scroll Animations & Smooth Physics

- **Motion / Framer Motion** — `https://github.com/motiondivision/motion` (`https://motion.dev`)
  - **Best for:** Layout transitions (`layoutId`), spring physics, gestures, `useScroll` / `useTransform`.
  - **Install:** `npm install motion` *(or `framer-motion` where already installed)*
- **Lenis** — `https://github.com/darkroomengineering/lenis` (`https://lenis.dev`)
  - **Best for:** Silky-smooth inertia scrolling synchronized with Motion or GSAP (always disable when `prefers-reduced-motion: reduce` is active).
  - **Install:** `npm install lenis`
- **GSAP** — `https://github.com/greensock/GSAP`
  - **Best for:** Complex timeline choreography and `ScrollTrigger` pinning.
  - **Install:** `npm install gsap`

---

## 6. 3D Elements & Video / Motion Graphics

- **React Three Fiber & Drei** — `https://github.com/pmndrs/react-three-fiber`, `https://github.com/pmndrs/drei`
  - **Best for:** Procedural React 3D WebGL scenes, shaders, orbital graphs, and interactive geometry (prefer low-poly procedural geometry over heavy `.glb` downloads; use `frameloop="demand"` offscreen or under reduced motion).
  - **Install:** `npm install three @types/three @react-three/fiber @react-three/drei`
- **Opus Motion Library** — `https://github.com/GovinduSasanka/opus-motion-library`
  - **Best for:** 600+ Remotion/React motion graphics templates (kinetic titles, data animations, lower thirds, UI transitions).
