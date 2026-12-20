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
