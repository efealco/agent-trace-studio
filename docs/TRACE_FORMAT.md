# Trace format (schemaVersion 1)

Every view in Agent Trace Studio consumes one **normalized trace format**. Foreign formats
(for example raw Anthropic Messages API transcripts) are converted by importers in
`src/core/trace/importers/`. The format is defined with zod in
[`src/core/trace/schema.ts`](../src/core/trace/schema.ts); that file is the source of truth
and this document mirrors it.

## Trace

| Field           | Type                   | Notes                                                                     |
| --------------- | ---------------------- | ------------------------------------------------------------------------- |
| `schemaVersion` | `1`                    | Required literal. Bump on breaking changes.                               |
| `id`            | `string`               | Unique within the library. Used in URLs (`/studio?trace=<id>`).           |
| `title`         | `string`               |                                                                           |
| `description`   | `string`               | Defaults to `""`.                                                         |
| `model`         | `string`               | Default model for steps that don't set one (used for pricing).            |
| `createdAt`     | ISO-8601 string        | With offset, e.g. `2026-11-04T10:12:00.000Z`.                             |
| `tags`          | `string[]`             | Defaults to `[]`.                                                         |
| `steps`         | `Step[]`               | Any order; consumers sort by `startMs` (stable).                          |
| `meta`          | `Record<string, Json>` | Free-form. `meta.sample === true` marks bundled **illustrative** samples. |

Trace-level validation also enforces **unique step ids** and that every `parentId` refers to
an existing step.

## Step

| Field        | Type         | Notes                                                                                                                               |
| ------------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | `string`     | Unique within the trace.                                                                                                            |
| `parentId`   | `string?`    | Nesting: tool result → its call; subagent steps → their `subagent_start`; `subagent_start` → the orchestrator's spawning tool call. |
| `agent`      | `string`     | Logical agent, e.g. `orchestrator`, `researcher`. Defaults to `"agent"`.                                                            |
| `kind`       | see below    |                                                                                                                                     |
| `startMs`    | `number ≥ 0` | Milliseconds since the start of the trace.                                                                                          |
| `durationMs` | `number ≥ 0` | Defaults to `0` (instantaneous events such as user messages).                                                                       |
| `content`    | `string?`    | Markdown. Used by `user`, `assistant`, `thinking`, `error`, `subagent_*`.                                                           |
| `tool`       | `Tool?`      | **Required** for `tool_call` and `tool_result`.                                                                                     |
| `usage`      | `Usage?`     | Token usage of the model response this step belongs to (attached once per response).                                                |
| `model`      | `string?`    | Overrides `trace.model` for pricing (e.g. Haiku subagents).                                                                         |

### Kinds

| Kind             | Meaning                                                                   |
| ---------------- | ------------------------------------------------------------------------- |
| `user`           | A user (human) message.                                                   |
| `assistant`      | Assistant text output.                                                    |
| `thinking`       | A thinking block / thinking summary.                                      |
| `tool_call`      | The model requested a tool (`tool_use` block).                            |
| `tool_result`    | The result fed back (`tool_result` block). `tool.isError` marks failures. |
| `error`          | An API / runtime error (e.g. `rate_limit_error`, 529).                    |
| `subagent_start` | A subagent began work (its steps nest under this one).                    |
| `subagent_end`   | A subagent finished.                                                      |

### Tool

```ts
{ name: string; callId?: string; input?: Json; output?: Json; isError: boolean /* default false */ }
```

`callId` is the Anthropic `tool_use` id and pairs calls with results
(`pairToolSteps()` in `src/core/trace/utils.ts`).

### Usage

```ts
{
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number /* default 0 */
  cacheWriteTokens: number /* default 0 */
}
```

These map 1:1 to the Messages API `usage` fields `input_tokens`, `output_tokens`,
`cache_read_input_tokens` and `cache_creation_input_tokens`. Cost is derived from
`src/core/pricing` (cache writes are billed at 1.25× the input price).

## Minimal example

```json
{
  "schemaVersion": 1,
  "id": "weather-demo",
  "title": "Weather lookup",
  "model": "claude-opus-5-5",
  "createdAt": "2026-12-01T09:00:00Z",
  "steps": [
    { "id": "s1", "kind": "user", "startMs": 0, "content": "Weather in Paris?" },
    {
      "id": "s2",
      "kind": "tool_call",
      "startMs": 900,
      "durationMs": 300,
      "tool": { "name": "get_weather", "callId": "toolu_1", "input": { "city": "Paris" } },
      "usage": { "inputTokens": 20, "outputTokens": 60, "cacheWriteTokens": 3100 }
    },
    {
      "id": "s3",
      "parentId": "s2",
      "kind": "tool_result",
      "startMs": 1200,
      "durationMs": 400,
      "tool": { "name": "get_weather", "callId": "toolu_1", "output": "18°C, sunny" }
    },
    {
      "id": "s4",
      "kind": "assistant",
      "startMs": 1600,
      "durationMs": 700,
      "content": "It's **18°C** and sunny.",
      "usage": { "inputTokens": 15, "outputTokens": 12, "cacheReadTokens": 3100 }
    }
  ]
}
```

## Importing Anthropic Messages API transcripts

`importAnthropicTranscript(data, options?)` accepts either an array of exchanges or
`{ id?, title?, description?, createdAt?, tags?, exchanges: [...] }`, where each exchange is:

```ts
{
  request: { model?: string; system?: unknown; messages: { role: 'user' | 'assistant'; content: string | Block[] }[] }
  response?: { id?, model?, content: Block[], usage?: { input_tokens, output_tokens, cache_read_input_tokens?, cache_creation_input_tokens? }, stop_reason? }
  error?: { type: string; message: string }   // instead of response, e.g. a 429
  agent?: string                               // for multi-agent transcripts
  startedAtMs?: number; durationMs?: number    // optional real timings
}
```

Rules:

- Each request carries the whole conversation; only **new** user messages (relative to the
  previous exchange of the same `agent`) are emitted.
- Response blocks map to steps: `thinking`/`redacted_thinking` → `thinking`, `text` →
  `assistant`, `tool_use`/`server_tool_use` → `tool_call`, inline `*_tool_result` →
  `tool_result`. Unknown blocks are skipped.
- User `tool_result` blocks become `tool_result` steps, parented to their call; `is_error`
  maps to `tool.isError`; text-only content arrays are joined.
- `usage` is attached to the first step of each response.
- Without timings, latency is synthesized (≈600 ms TTFT + 14 ms/output token) and split
  across blocks by size.

`importAny()` / `importJsonText()` auto-detect normalized traces vs. transcripts and are what
the Import dialog uses. `exportTraceJson()` always produces a trace that re-imports losslessly.
