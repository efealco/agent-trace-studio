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
