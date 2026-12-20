import { z } from 'zod'
import type Anthropic from '@anthropic-ai/sdk'
import type { Json } from '@/core/trace/schema'
import {
  CALCULATOR_CONSTANTS,
  CALCULATOR_FUNCTIONS,
  evaluateExpression,
  tidyNumber,
} from './calculator'
import {
  runJs,
  RUN_JS_DEFAULT_TIMEOUT_MS,
  RUN_JS_MAX_TIMEOUT_MS,
  type SandboxWorkerFactory,
} from './runJs'
import { searchDocs } from './searchDocs'
import { DOCS } from './corpus'

/**
 * The live agent's toolset: four safe, in-browser tools. Each tool has
 *  - a strict JSON schema sent to the model (`additionalProperties: false`),
 *  - a zod schema that validates the parsed input before anything runs
 *    (with eager input streaming the API no longer validates inputs), and
 *  - an executor that returns JSON or throws (thrown errors become
 *    `is_error` tool results).
 */
export type ToolName = 'calculator' | 'run_js' | 'search_docs' | 'get_time'

export interface ToolContext {
  signal?: AbortSignal
  workerFactory?: SandboxWorkerFactory
  now?: () => Date
}

export interface LiveTool<I> {
  name: ToolName
  label: string
  blurb: string
  definition: Anthropic.Tool
  input: z.ZodType<I>
  run: (input: I, ctx: ToolContext) => Promise<Json>
}

export class ToolError extends Error {
  override name = 'ToolError'
}

/* -------------------------------------------------------------- calculator */

const calculatorInput = z.strictObject({
  expression: z.string().trim().min(1, 'expression must not be empty').max(500),
})

const calculator: LiveTool<z.infer<typeof calculatorInput>> = {
  name: 'calculator',
  label: 'Calculator',
  blurb: 'Exact arithmetic with a real parser (no eval).',
  definition: {
    name: 'calculator',
    description: `Evaluate an arithmetic expression exactly and return the numeric result. Use it for any non-trivial arithmetic instead of computing in your head. Supports + - * / % ^ (power), parentheses, factorial (!), scientific notation (4e7), constants ${CALCULATOR_CONSTANTS.join(', ')} and functions ${CALCULATOR_FUNCTIONS.join(', ')}. No variables or assignments.`,
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        expression: {
          type: 'string',
          description: 'The expression, e.g. "40e6 * 1536 * 4 / 1024^3"',
        },
      },
      required: ['expression'],
      additionalProperties: false,
    },
  },
  input: calculatorInput,
  run: async ({ expression }) => {
    try {
      return { expression, result: tidyNumber(evaluateExpression(expression)) }
    } catch (e) {
      throw new ToolError((e as Error).message)
    }
  },
}

/* ------------------------------------------------------------------ run_js */

const runJsInput = z.strictObject({
  code: z.string().min(1, 'code must not be empty').max(20_000),
  timeout_ms: z.number().int().min(100).max(RUN_JS_MAX_TIMEOUT_MS).optional(),
})

const runJsTool: LiveTool<z.infer<typeof runJsInput>> = {
  name: 'run_js',
  label: 'Run JavaScript',
  blurb: 'Sandboxed Web Worker, no network, hard timeout.',
  definition: {
    name: 'run_js',
    description: `Run JavaScript in an isolated sandbox (a Web Worker) and return the value of its \`return\` statement plus captured console output. The code is the body of an async function: use \`return\` for the result, \`await\` is allowed. There is NO network, storage, DOM, eval or import; standard built-ins (Math, JSON, Date, Intl, Array, Map...) work. Time limit ${RUN_JS_DEFAULT_TIMEOUT_MS} ms by default (max ${RUN_JS_MAX_TIMEOUT_MS}). Use it for data transformation, simulations and multi-step calculations.`,
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Function body to execute; end with `return value`.' },
        timeout_ms: {
          type: 'integer',
          description: `Optional time limit in ms (100-${RUN_JS_MAX_TIMEOUT_MS}).`,
        },
      },
      required: ['code'],
      additionalProperties: false,
    },
  },
  input: runJsInput,
  run: async ({ code, timeout_ms }, ctx) => {
    const r = await runJs(code, {
      timeoutMs: timeout_ms,
      signal: ctx.signal,
      factory: ctx.workerFactory,
    })
    if (!r.ok) {
      const logs = r.logs.length ? `\nConsole output:\n${r.logs.join('\n')}` : ''
      throw new ToolError(`${r.error ?? 'Execution failed'}${logs}`)
    }
    return { result: (r.value ?? null) as Json, logs: r.logs, durationMs: r.durationMs }
  },
}

/* ------------------------------------------------------------- search_docs */

const searchInput = z.strictObject({
  query: z.string().trim().min(2, 'query is too short').max(300),
  top_k: z.number().int().min(1).max(5).optional(),
})

const searchDocsTool: LiveTool<z.infer<typeof searchInput>> = {
  name: 'search_docs',
  label: 'Search docs',
  blurb: `BM25 keyword search over ${DOCS.length} bundled notes.`,
  definition: {
    name: 'search_docs',
    description: `Keyword (BM25) search over a small internal knowledge base of engineering notes about vector databases (memory sizing, HNSW, product quantization, filtering, hybrid search, choosing an engine) and agent patterns (tool loops, planning, prompt caching, evals, guardrails, multi-agent, context management). Returns the best matching notes with an id, title, score and snippet. Cite notes by id.`,
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Keywords to search for.' },
        top_k: { type: 'integer', description: 'Number of results (1-5, default 3).' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
  input: searchInput,
  run: async ({ query, top_k }) => {
    const hits = searchDocs(query, top_k ?? 3)
    return { query, results: hits.map((h) => ({ ...h })) }
  },
}

/* ---------------------------------------------------------------- get_time */

const timeInput = z.strictObject({
  timezone: z
    .string()
    .max(64)
    .optional()
    .refine(
      (tz) => {
        if (tz === undefined) return true
        try {
          new Intl.DateTimeFormat('en-US', { timeZone: tz })
          return true
        } catch {
          return false
        }
      },
      { message: 'timezone must be a valid IANA time zone, e.g. "Europe/Paris"' },
    ),
})

const getTime: LiveTool<z.infer<typeof timeInput>> = {
  name: 'get_time',
  label: 'Get time',
  blurb: 'Current date and time, any IANA time zone.',
  definition: {
    name: 'get_time',
    description:
      "Get the current date and time from the visitor's browser clock, optionally in a specific IANA time zone (e.g. 'Asia/Tokyo'). Returns ISO-8601 UTC, a localized string and the Unix timestamp.",
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        timezone: {
          type: 'string',
          description: 'IANA time zone name; defaults to the browser zone.',
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  input: timeInput,
  run: async ({ timezone }, ctx) => {
    const now = ctx.now?.() ?? new Date()
    const tz = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    return {
      iso: now.toISOString(),
      local: new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        dateStyle: 'full',
        timeStyle: 'long',
      }).format(now),
      timezone: tz,
      unix: Math.floor(now.getTime() / 1000),
    }
  },
}

/* ---------------------------------------------------------------- registry */

// Erase the per-tool input type so tools can live in one ordered list.
export type AnyLiveTool = LiveTool<never> & {
  input: z.ZodType<unknown>
  run: (input: never, ctx: ToolContext) => Promise<Json>
}

export const TOOLS = [calculator, searchDocsTool, runJsTool, getTime] as unknown as AnyLiveTool[]

export const TOOL_NAMES = TOOLS.map((t) => t.name)

export function getTool(name: string): AnyLiveTool | undefined {
  return TOOLS.find((t) => t.name === name)
}

export type ToolOutcome = { ok: true; output: Json } | { ok: false; error: string }

/** Format zod issues as a short message the model can act on. */
export function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((i) => `${i.path.length ? i.path.join('.') : 'input'}: ${i.message}`)
    .join('; ')
}

/**
 * Validate a model-supplied tool input with zod and execute it.
 * Never throws: unknown tools, invalid input and runtime failures all come
 * back as `{ ok: false }` so the loop can return an `is_error` tool result.
 */
export async function executeTool(
  name: string,
  rawInput: unknown,
  ctx: ToolContext = {},
  enabled: readonly string[] = TOOL_NAMES,
): Promise<ToolOutcome> {
  const tool = getTool(name)
  if (!tool || !enabled.includes(name)) return { ok: false, error: `Unknown tool "${name}"` }
  const parsed = tool.input.safeParse(rawInput)
  if (!parsed.success) {
    return { ok: false, error: `Invalid input for ${name}: ${formatIssues(parsed.error)}` }
  }
  try {
    const run = tool.run as (input: unknown, ctx: ToolContext) => Promise<Json>
    return { ok: true, output: await run(parsed.data, ctx) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
