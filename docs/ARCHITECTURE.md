# Architecture

Agent Trace Studio is a static React 19 + TypeScript single-page app. Everything runs in the
browser: there is no server and no API key is ever bundled. The only external call is a live run
with the visitor's own key, sent directly to `api.anthropic.com`. This document is written for the
engineers building feature views **in parallel**: read "Rules" and "Folder ownership" first.

```
src/
├── main.tsx                 entry: mounts <App/>, imports global CSS
├── styles/index.css         Tailwind v4 + design tokens (CSS variables, light/dark)
├── lib/                     tiny framework helpers (cn, useMediaQuery)
├── core/                    framework-agnostic domain logic (pure TS, unit-tested)
│   ├── trace/               zod schema + types, validation, utils, export, importers/
│   ├── playback/            PlaybackEngine, timeline queries, Zustand store wrapper
│   ├── pricing/             model price table + cost functions
│   └── traces/              TraceBuilder DSL, samples/, registry (trace library store)
├── design/                  design system: tokens, formatters, primitives (import from '@/design')
├── app/                     shell: routing, layout, top bar, sidebar, playback bar, inspector
│   │                        panel, command palette, shortcuts, view registry
│   ├── views.ts             ← VIEW REGISTRY (tab order)
│   └── types.ts             ViewDefinition + defineView()
└── features/                one folder per feature (see ownership)
    ├── list/                Steps view (default), implemented
    ├── inspector/           right-hand step inspector, implemented
    ├── graph/  timeline/  analytics/  compare/  live/   studio views, implemented
    └── landing/             "/" route, implemented
```

Routing: `BrowserRouter` with `basename = import.meta.env.BASE_URL`. Routes are `/` (landing)
and `/studio?trace=<id>&view=<id>`. GitHub Pages has no rewrites, so the build copies
`index.html` to `404.html` (see `vite.config.ts`). Locally `vite`/`vite preview` handle SPA
fallback. Deploy base comes from `VITE_BASE` (`/agent-trace-studio/` in CI).

## Folder ownership

| Folder                   | Owner                                                              |
| ------------------------ | ------------------------------------------------------------------ |
| `src/features/graph`     | Graph workstream                                                   |
| `src/features/timeline`  | Timeline workstream                                                |
| `src/features/analytics` | Analytics workstream                                               |
| `src/features/compare`   | Compare workstream                                                 |
| `src/features/live`      | Live-run workstream                                                |
| `src/features/landing`   | Landing workstream                                                 |
| everything else          | Foundation (shared) — request changes via `docs/SHARED_CHANGES.md` |

## Rules for feature agents

1. **Only edit files inside your feature folder.** Exception: `package.json` /
   `package-lock.json` to add a dependency (`npm i <pkg>`). Keep heavy deps (three.js,
   xyflow, charts…) inside your lazily loaded view so they land in your chunk only.
2. Need a shared change (new token, store field, primitive, core helper)? Write it up in
   `docs/SHARED_CHANGES.md`, and work around it locally (a private helper in your folder).
3. Your view's `index.ts` already exports a `ViewDefinition`; keep its `id` and export name.
   Keep the view component as the default export.
4. Read state through the stores below; never mutate a `Trace` object. Use
   `useTraceLibrary.getState().addTrace()` to add a new trace (e.g. Live runs).
5. Use the design primitives and step-kind colors so the studio reads as one product.
6. Respect `prefers-reduced-motion` (motion components already do via `<MotionConfig
reducedMotion="user">`; for canvas/WebGL check `useReducedMotion()` from `motion/react`).
7. Each view is wrapped in an error boundary and `Suspense`; a crash in your view won't take
   down the app, but keep the console clean (CI e2e fails on console errors).
8. Tests live next to code (`*.test.ts(x)`), run with Vitest + Testing Library (jsdom).
   Keep `npm run lint && npm run typecheck && npm run test:run && npm run build` green.

## Registering a view

Already done for every current view. For reference:

```ts
// src/features/graph/index.ts
import { lazy } from 'react'
import { Network } from 'lucide-react'
import { defineView } from '@/app/types'

export const graphView = defineView({
  id: 'graph', // used in ?view=graph
  label: 'Graph',
  icon: Network,
  description: 'See the run as a live node graph', // command palette hint
  component: lazy(() => import('./GraphView')), // own chunk
})
```

`src/app/views.ts` lists the views in tab order and assigns shortcuts `1..9` by position
(`listView`=1, graph=2, timeline=3, analytics=4, compare=5, live=6). View components take
**no props**; they render inside an absolutely positioned, full-size container
(`absolute inset-0`) so use `h-full` and manage your own scrolling (`<ScrollArea>`).

## Reading playback state

`src/core/playback/store.ts` exports `usePlaybackStore` (Zustand) wrapping a single
`PlaybackEngine`. Always select narrowly — `timeMs` changes every animation frame while playing.

```ts
import { usePlaybackStore, useVisibleSteps, useSelectedStep } from '@/core/playback/store'

const timeline = usePlaybackStore((s) => s.timeline) // Timeline | null (see below)
const timeMs = usePlaybackStore((s) => s.timeMs) // virtual clock (ms since trace start)
const cursor = usePlaybackStore((s) => s.cursor) // index of last started step, -1 before first
const totals = usePlaybackStore((s) => s.totals) // running { usage, tokens, cost, steps, toolCalls, errors }
const playing = usePlaybackStore((s) => s.playing)
const selectedId = usePlaybackStore((s) => s.selectedStepId)
const hoveredId = usePlaybackStore((s) => s.hoveredStepId) // cross-view hover linking
const visible = useVisibleSteps() // steps started so far (memoized per cursor)
const selected = useSelectedStep() // Step | null

// actions (stable references)
const {
  play,
  pause,
  toggle,
  stepForward,
  stepBack,
  seek,
  seekToStep,
  setSpeed,
  selectStep,
  hoverStep,
  setFollowCursor,
} = usePlaybackStore.getState()
selectStep(id) // select + pause + seek to it (default)
selectStep(id, { seek: false }) // select only (e.g. clicking an already visible item)
hoverStep(id | null) // highlight across views
```

`Timeline` (from `buildTimeline(trace)`, `src/core/playback/timeline.ts`) is precomputed and
immutable: `steps` (sorted), `starts`, `indexById`, `stepCosts`, `cumulative` (running totals
after each step), `durationMs`, `trace`. Pure helpers: `cursorAt`, `visibleStepsAt`,
`activeStepsAt` (in-flight steps at t), `totalsAt`, `finalTotals`. They are cheap (binary
search) and safe to call in render or per frame.

Selection follows the playback cursor while `followCursor` is true (default; reset by
play/step/seek). Selecting a step manually turns following off.

Other stores:

- `useTraceLibrary` (`src/core/traces/registry.ts`): `samples`, `imported`, `addTrace`,
  `removeTrace`, `getTrace`; `allTraces(state)` lists imported + samples. Compare can use it to
  pick a second trace.
- `useUiStore` (`src/app/store.ts`): theme, panel visibility, dialogs. Feature views rarely
  need it; read-only use is fine.

Useful core helpers (`@/core/trace/utils`): `stepTitle`, `stepSummary`, `stepDepths`
(subagent nesting depth), `pairToolSteps` (call → result), `buildChildrenIndex`,
`listAgents`, `traceDurationMs`, `totalTokens`, `stripMarkdown`. Pricing (`@/core/pricing`):
`costForStep`, `costForTrace`, `costForUsage`, `uncachedCost`, `getModelPrice`, `MODEL_PRICES`.
`TraceBuilder` (`@/core/traces/builder`) builds realistic traces for tests and fixtures.

## Design system (`import { … } from '@/design'`)

Primitives: `Button`, `IconButton` (built-in tooltip + `shortcut`), `Badge`, `Kbd`, `Card`,
`Panel`, `Tabs`, `Tooltip`, `Dialog`, `Toggle`, `ScrollArea`, `Skeleton`, `EmptyState`,
`JsonView`, `Markdown` (safe: no raw HTML), `KindIcon`, `KindBadge`, `Stat`.
Formatters: `formatNumber`, `formatTokens`, `formatCost`, `formatDuration`, `formatClock`,
`formatPercent`, `formatDate`, `formatShortcut`. Class merging: `cn()` from `@/lib/cn`.

Tailwind tokens (CSS variables, flip with the theme): `bg-bg`, `bg-bg-elevated`,
`bg-surface`, `bg-surface-2`, `bg-surface-hover`, `border-line`, `border-line-strong`,
`text-fg`, `text-muted`, `text-subtle`, `text-accent`/`bg-accent`, plus utilities `glass`,
`shadow-elevated`, `focus-ring`, `bg-accent-gradient`, `text-accent-gradient`, `bg-grid`.
Fonts: Inter Variable (`font-sans`), JetBrains Mono Variable (`font-mono`).
Theme: `.dark` class on `<html>` (default dark). Motion presets: `spring`, `easeOut`.

### Step-kind colors

Use `STEP_KIND_META[kind]` or `stepKindMeta(step)` (the latter renders failed tool results with
the error palette). Each entry has `label`, `short`, `icon` (lucide), `cssVar`
(`var(--kind-…)` for SVG/canvas), and class strings `text`, `bg`, `solid`, `border`, `ring`.

| Kind                            | Token              | Dark hue |
| ------------------------------- | ------------------ | -------- |
| user                            | `kind-user`        | blue     |
| assistant                       | `kind-assistant`   | violet   |
| thinking                        | `kind-thinking`    | pink     |
| tool_call                       | `kind-tool_call`   | amber    |
| tool_result                     | `kind-tool_result` | emerald  |
| error (and failed tool results) | `kind-error`       | red      |
| subagent_start / subagent_end   | `kind-subagent`    | cyan     |

For agents (lanes, legends) use `agentColor(index)`. For WebGL you can read the resolved
color with `getComputedStyle(document.documentElement).getPropertyValue('--kind-user')`
(values are `oklch(...)`; re-read when the theme changes).

## Keyboard shortcuts

Defined once in `src/app/shortcuts.ts`, handled in `src/app/useGlobalShortcuts.ts`: Space
play/pause, ←/→ step, Shift+←/→ start/end, `[`/`]` speed, ⌘/Ctrl+K palette, 1–6 views, J/K
next/previous trace, I inspector, B sidebar, T theme, ? help. Shortcuts are ignored while
typing in inputs. If your view needs local keys, handle them on a focused element and call
`e.stopPropagation()`.

## Testing & CI

- `npm run test:run` (Vitest, jsdom). `npm run coverage` reports coverage for `src/core`
  (target > 90%).
- `npm run e2e` builds with base `/agent-trace-studio/`, serves with `vite preview` and runs
  Playwright (`e2e/`). Locally it uses the preinstalled Chromium if the bundled one is missing.
- `.github/workflows/ci.yml` runs lint, format check, typecheck, unit tests, build, e2e.
  `.github/workflows/deploy.yml` deploys `dist/` to GitHub Pages on push to `main`.
