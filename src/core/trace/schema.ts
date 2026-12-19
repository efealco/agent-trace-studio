import { z } from 'zod'

/**
 * Normalized trace format, version 1.
 *
 * Every view in the studio consumes this shape and only this shape. Importers
 * (see ./importers) translate foreign formats such as raw Anthropic Messages
 * API transcripts into it. See docs/TRACE_FORMAT.md for the full reference.
 */
export const SCHEMA_VERSION = 1 as const

export const STEP_KINDS = [
  'user',
  'assistant',
  'thinking',
  'tool_call',
  'tool_result',
  'error',
  'subagent_start',
  'subagent_end',
] as const

export const stepKindSchema = z.enum(STEP_KINDS)
export type StepKind = z.infer<typeof stepKindSchema>

const nonNegativeInt = z.number().int().nonnegative()

export const usageSchema = z.object({
  inputTokens: nonNegativeInt,
  outputTokens: nonNegativeInt,
  cacheReadTokens: nonNegativeInt.default(0),
  cacheWriteTokens: nonNegativeInt.default(0),
})
export type Usage = z.infer<typeof usageSchema>

/** Any JSON value. Tool inputs and outputs are arbitrary JSON. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export const jsonSchema: z.ZodType<Json> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonSchema),
    z.record(z.string(), jsonSchema),
  ]),
)

export const toolSchema = z.object({
  /** Tool name as declared to the model, e.g. `web_search`. */
  name: z.string().min(1),
  /** The Anthropic `tool_use` id, used to pair calls with results. */
  callId: z.string().optional(),
  input: jsonSchema.optional(),
  output: jsonSchema.optional(),
  isError: z.boolean().default(false),
})
export type ToolInfo = z.infer<typeof toolSchema>

export const stepSchema = z
  .object({
    id: z.string().min(1),
    /** Parent step id; used for subagent nesting and call/result pairing. */
    parentId: z.string().optional(),
    /** Logical agent that produced the step, e.g. `orchestrator`, `researcher`. */
    agent: z.string().min(1).default('agent'),
    kind: stepKindSchema,
    /** Milliseconds since the start of the trace. */
    startMs: z.number().nonnegative(),
    durationMs: z.number().nonnegative().default(0),
    /** Human readable content (markdown). Used by text-like kinds. */
    content: z.string().optional(),
    tool: toolSchema.optional(),
    usage: usageSchema.optional(),
    model: z.string().optional(),
  })
  .superRefine((step, ctx) => {
    if ((step.kind === 'tool_call' || step.kind === 'tool_result') && !step.tool) {
      ctx.addIssue({
        code: 'custom',
        path: ['tool'],
        message: `${step.kind} steps require a tool object`,
      })
    }
  })
export type Step = z.infer<typeof stepSchema>
export type StepInput = z.input<typeof stepSchema>

export const traceSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    id: z.string().min(1),
    title: z.string().min(1),
    description: z.string().default(''),
    model: z.string().min(1),
    /** ISO-8601 timestamp. */
    createdAt: z.iso.datetime({ offset: true }),
    tags: z.array(z.string()).default([]),
    steps: z.array(stepSchema),
    /** Free-form metadata. `sample: true` marks illustrative bundled traces. */
    meta: z.record(z.string(), jsonSchema).default({}),
  })
  .superRefine((trace, ctx) => {
    const ids = new Set<string>()
    trace.steps.forEach((step, i) => {
      if (ids.has(step.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['steps', i, 'id'],
          message: `duplicate step id "${step.id}"`,
        })
      }
      ids.add(step.id)
    })
    trace.steps.forEach((step, i) => {
      if (step.parentId !== undefined && !ids.has(step.parentId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['steps', i, 'parentId'],
          message: `unknown parentId "${step.parentId}"`,
        })
      }
    })
  })
export type Trace = z.infer<typeof traceSchema>
export type TraceInput = z.input<typeof traceSchema>
