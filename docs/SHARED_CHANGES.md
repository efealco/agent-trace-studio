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
