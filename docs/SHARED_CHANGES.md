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
