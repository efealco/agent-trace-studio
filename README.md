<div align="center">

# Agent Trace Studio

**Visualize, replay, debug and compare LLM agent runs.**
Every user turn, thought, tool call and result of a Claude tool-use loop, with timing, tokens and cost, replayed like a video.

[**Live demo →**](https://efealco.github.io/agent-trace-studio/) · [Architecture](docs/ARCHITECTURE.md) · [Trace format](docs/TRACE_FORMAT.md)

[![Agent Trace Studio landing page: a multi-agent sample trace rendered as a glowing 3D helix next to the headline "Replay every step your agent takes."](docs/hero.png)](https://efealco.github.io/agent-trace-studio/)

![Demo: the studio replaying the multi-agent sample at 4×, steps streaming into the list while totals tick up](docs/demo.gif)

<sub>The landing hero is a live three.js scene of a bundled sample trace: each node is a step, tool calls arc out and back, subagents spiral off and merge.</sub>

<details>
<summary>Studio screenshot</summary>

![Agent Trace Studio: a multi-agent run mid-playback, with the step list, inspector and playback bar](docs/screenshot.png)

</details>

</div>

## Why

Agent runs are long, branching and expensive. Logs show _what_ happened, but not _when_,
_in parallel with what_, or _what it cost_. Agent Trace Studio turns a run into an interactive
timeline you can scrub, step through and inspect. It runs fully offline in the browser with
bundled sample traces. Nothing is sent anywhere.

## Features

- **Playback engine**: play, pause, step and scrub through a run at 0.5×–8×. Running totals
  (tokens, cost, tool calls, errors) update live, and steps still in progress pulse.
- **Step list**: a chronological, filterable list of every step, with subagent nesting,
  per-step latency, tokens and cost. It follows playback automatically.
- **Inspector**: full detail for any step. Markdown content, collapsible syntax-colored JSON
  for tool input and output, a cache-aware cost breakdown ("saved $x via cache"), call↔result
  jumping and ancestry breadcrumbs.
- **Multi-agent aware**: parallel subagents with overlapping time ranges and `parentId`
  nesting. Each step is priced with its own model, for example Haiku subagents under an
  Opus orchestrator.
- **Import / export**: drop in a normalized trace or a **raw Anthropic Messages API
  transcript** (`text`, `thinking`, `tool_use`, `tool_result`, server tools, `usage` with
  cache fields). Exports re-import losslessly.
- **Keyboard first**: ⌘K command palette (views, traces, actions, and search across every
  step), Space/←/→ playback, 1–6 views, `?` for help.
- **Polished UI**: dark-first with a light theme, glass panels, one accent gradient, Inter
  and JetBrains Mono, motion micro-interactions. It respects `prefers-reduced-motion`.
- **Coming next** (parallel workstreams): agent graph, Gantt timeline, cost & cache
  analytics, run comparison, and live runs against Claude in the browser with your own key.

> The five bundled traces are **illustrative samples**: hand-authored to be realistic
> (latencies, token counts, prompt-cache reads), not real recordings. They cover research
> with web search, a coding agent fixing a failing test, data analysis with code execution,
> a multi-agent orchestrator with three parallel subagents, and a failing run with retries,
> backoff and rate limits.

## Tech stack

React 19 · TypeScript (strict) · Vite · Tailwind CSS v4 · Zustand · zod · React Router ·
Motion · lucide · Vitest + Testing Library · Playwright · ESLint (flat) + Prettier ·
GitHub Actions → GitHub Pages.

## Architecture

```
src/core/       pure TS domain: trace schema (zod) + importers, playback engine,
                pricing, sample traces + library store   (unit-tested, >95% coverage)
src/design/     design tokens, step-kind color system, primitives, formatters
src/app/        shell: routing, top bar, sidebar, playback bar, inspector panel,
                command palette, shortcuts, view registry
src/features/   one folder per view (list, inspector, graph, timeline, analytics,
                compare, live, landing): lazily loaded, independently owned
```

- **Normalized trace format** (`schemaVersion: 1`): one validated shape that every view
  consumes. See [docs/TRACE_FORMAT.md](docs/TRACE_FORMAT.md).
- **Framework-agnostic `PlaybackEngine`**: a virtual clock over a precomputed timeline, with
  O(log n) "what's visible / running totals at t" queries. The rAF scheduler is injected so
  tests can drive it deterministically. React reads it through a thin Zustand store.
- **View registry**: features plug in with `defineView({ id, label, icon, component, shortcut })`.
  Each view is code-split and isolated by an error boundary.

More detail, including the extension guide, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
npm run test:run     # unit tests (npm run coverage for the report)
npm run e2e          # Playwright end-to-end tests against a production build
npm run build        # production build to dist/
```

Other scripts: `lint`, `format`, `typecheck`, `preview`, `screenshot`.
To build for a sub-path, set `VITE_BASE` (CI uses `/agent-trace-studio/`).

## Pricing used for cost estimates

USD per 1M tokens (cache writes = 1.25× input):

| Model             | Input | Output | Cache read |
| ----------------- | ----: | -----: | ---------: |
| claude-opus-5-5   |  4.00 |  20.00 |       0.20 |
| claude-sonnet-5-5 |  2.00 |  10.00 |       0.10 |
| claude-haiku-5-5  |  0.10 |   0.50 |      0.005 |
| claude-fable-5-2  |  8.00 |  40.00 |       0.20 |
