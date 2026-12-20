# Shared changes requested by feature workstreams

Feature agents must not edit files outside their own `src/features/<name>/` folder (except
`package.json` / `package-lock.json` to add a dependency). If you need a change in shared code
(`src/core`, `src/design`, `src/app`, `src/styles`, docs, CI), describe it here instead and
work around it locally until it is merged.

Use one entry per request:

```md
## <feature> — <short title>

- **Where:** file(s) / symbol(s)
- **What:** the change you need (API shape, new token, new store field…)
- **Why:** what it unblocks
- **Workaround in place:** how your feature copes until then
```

---

## landing — Open Graph image and social meta tags

- **Where:** `index.html` `<head>`
- **What:** add `<meta property="og:image" content="https://efealco.github.io/agent-trace-studio/og.png">`
  (a 1200×630 crop of `docs/hero.png` copied to `public/og.png`), `og:url`, `og:type=website`,
  and `twitter:card=summary_large_image` + `twitter:image`. Optionally align `<title>` with the
  landing's `Agent Trace Studio · Replay and debug LLM agent runs`.
- **Why:** link previews (GitHub, LinkedIn, X) currently have no image; the landing can only set
  title/description at runtime, which crawlers do not execute.
- **Workaround in place:** `LandingPage` sets `document.title` and `meta[name=description]` while
  mounted; `docs/hero.png` is ready to be cropped.

## landing — optional: expose a `<link rel="modulepreload">` hint policy for heavy chunks

- **Where:** `vite.config.ts`
- **What:** nothing required. FYI: the hero imports `three` as its own dynamic entry, so the build
  emits `three.module-*.js` (~740 kB, 187 kB gzip) separately from `HeroScene-*.js` (~180 kB).
  Both load only at idle on the landing page, never for `/studio`. If someone adds `manualChunks`,
  please keep `three` / `@react-three/*` out of shared chunks.
- **Why:** keeps the 3D cost off the LCP path and out of the studio bundle.
- **Workaround in place:** the dynamic-import split described above.

## live — open `#t=` share links from any view

- **Where:** `src/app/Studio.tsx`
- **What:** one line inside `Studio()`, after `useStudioUrl()`:
  `useSharedTraceImport((trace) => setTrace(trace.id))` with
  `import { useSharedTraceImport } from '@/features/live'`. The hook (exported from the live
  feature's `index.ts`, tiny, no SDK) decodes the gzip+base64url payload, validates it with
  `importAny`, adds it to the library, selects it and strips the hash. It is idempotent, so the
  Live view can keep calling it too.
- **Why:** share links should open on whatever view they name, not only `?view=live`.
- **Workaround in place:** links are built as `studio?view=live#t=…` (no `trace=` param, which
  Studio would redirect before the hash is read) and the Live view runs the hook on mount; the
  hash is also captured when the studio chunk loads.

## live — keep playback at the live edge when a trace updates in place

- **Where:** `src/app/Studio.tsx` (the `loadTrace(trace)` effect)
- **What:** when the new `trace` has the same `id` as the loaded one (a live run re-published via
  `addTrace`), call `loadTrace(trace, { atEnd: true })` (or keep the current time) instead of
  resetting to 0.
- **Why:** a live run republishes its growing trace every ~250 ms; other views should follow it.
- **Workaround in place:** the live feature calls `usePlaybackStore.getState().loadTrace(trace,
{ atEnd: true })` before `addTrace`, so Studio's identity check skips its reset.

## live — configurable e2e port

- **Where:** `playwright.config.ts`
- **What:** `const PORT = Number(process.env.PW_PORT ?? 4173)`.
- **Why:** parallel workstreams on one machine collide on port 4173 (and `reuseExistingServer`
  can silently test another branch's build).
- **Workaround in place:** none committed; verified locally with an untracked config copy.

## graph — Playwright e2e port collides between parallel worktrees

- **Where:** `playwright.config.ts`
- **What:** read the port from an env var (e.g. `PW_PORT ?? 4173`) and use it for both
  `baseURL` and `webServer`.
- **Why:** with `reuseExistingServer`, a run on a shared machine silently tests another
  worktree's build that is already listening on 4173.
- **Workaround in place:** the graph e2e was verified with a scratch config that only
  overrides the port (not committed).

## graph — Playback chrome cost on very long traces

- **Where:** `src/app/shell/Scrubber.tsx` / `PlaybackBar.tsx`, `src/features/list`
- **What:** profile with a ~500-step trace (`syntheticTrace(500)` in
  `src/features/graph/synthetic.ts` generates one). While playing at 8x, the Steps view runs
  at a median of ~20 fps in headless Chromium, the 42-step sample at 60 fps. Probably the per-frame
  re-render of one scrubber tick per step and the list's growing `AnimatePresence`.
- **Why:** smooth playback on long real-world runs in every view.
- **Workaround in place:** the graph view culls off-screen nodes and edges
  (`onlyRenderVisibleElements` above 120 steps). Per-frame work is limited to the few
  mounted nodes.

## graph — Silence the `react-compiler-runtime` directive warning

- **Where:** `vite.config.ts` (`build.rollupOptions.onwarn` or `onLog`)
- **What:** ignore `MODULE_LEVEL_DIRECTIVE` warnings coming from `node_modules`.
- **Why:** `@xyflow/react` v13 ships `react-compiler-runtime`, whose `"use no memo"`
  directive makes `vite build` print a harmless warning.
- **Workaround in place:** none needed; the warning does not affect the bundle.

## timeline / analytics / compare — `useElementSize` hook

- **Where:** `src/lib/useElementSize.ts` (new)
- **What:** `useElementSize(ref): { width, height }` backed by `ResizeObserver` (no re-render when the
  size is unchanged).
- **Why:** every SVG chart and the timeline need their container size; other views (graph, live)
  likely do too.
- **Workaround in place:** `src/features/timeline/useElementSize.ts`, also imported by analytics
  and compare.

## compare — second trace in the URL

- **Where:** `src/app/useStudioUrl.ts`
- **What:** an optional `vs` search param (`/studio?trace=a&view=compare&vs=b`) with
  `compareId` / `setCompare` exposed by the hook.
- **Why:** makes comparisons shareable and survives reloads.
- **Workaround in place:** the chosen trace is kept in `sessionStorage` (`ats:compare-with`).

## analytics / compare — shared chart primitives

- **Where:** `src/design/charts/` (new), or keep feature-local
- **What:** promote `ChartCard` (titled card with a data-table toggle), `ChartLegend`,
  `ChartTooltip`, `LineChart` (step-after series + playback cursor) and the `niceTicks` /
  `formatMsShort` scale helpers.
- **Why:** compare reuses them from `src/features/analytics/`; a shared home avoids
  cross-feature imports.
- **Workaround in place:** `src/features/compare` imports from `src/features/analytics/charts`
  (same owner).

## timeline — `stepKindMeta` text-on-fill color

- **Where:** `src/design/tokens.ts`, `src/styles/index.css`
- **What:** a `--kind-fg` token for text drawn on solid kind fills (white in light theme, near
  black in dark).
- **Why:** labels inside timeline bars.
- **Workaround in place:** the timeline sets a local `--tl-bar-text` variable per theme.
