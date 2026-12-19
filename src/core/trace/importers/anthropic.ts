import { z } from 'zod'
import { SCHEMA_VERSION, type Json, type Step, type Trace, type Usage } from '../schema'
import { parseTrace } from '../validate'

/* -------------------------------------------------------------------------- */
/*  Raw Anthropic Messages API transcript                                      */
/* -------------------------------------------------------------------------- */
/*
 * A transcript is an ordered list of request/response exchanges, exactly as a
 * tool-use loop would send to and receive from `POST /v1/messages`. Each
 * request carries the full conversation so far; we only emit the messages that
 * are new relative to the previous exchange.
 *
 * Optional timing (`startedAtMs`, `durationMs`) is honoured when present,
 * otherwise realistic timings are synthesized from token counts.
 */

const looseBlock = z.looseObject({ type: z.string() })

const rawUsageSchema = z.looseObject({
  input_tokens: z.number().int().nonnegative().default(0),
  output_tokens: z.number().int().nonnegative().default(0),
  cache_read_input_tokens: z.number().int().nonnegative().nullish(),
  cache_creation_input_tokens: z.number().int().nonnegative().nullish(),
})

const rawMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.union([z.string(), z.array(looseBlock)]),
})

const rawExchangeSchema = z.object({
  request: z.looseObject({
    model: z.string().optional(),
    system: z.unknown().optional(),
    messages: z.array(rawMessageSchema),
  }),
  response: z
    .looseObject({
      id: z.string().optional(),
      model: z.string().optional(),
      content: z.array(looseBlock),
      usage: rawUsageSchema.optional(),
      stop_reason: z.string().nullish(),
    })
    .optional(),
  error: z.looseObject({ type: z.string(), message: z.string() }).optional(),
  /** Agent name for multi-agent transcripts. */
  agent: z.string().optional(),
  startedAtMs: z.number().nonnegative().optional(),
  durationMs: z.number().nonnegative().optional(),
})

export const anthropicTranscriptSchema = z.union([
  z.array(rawExchangeSchema),
  z.looseObject({
    id: z.string().optional(),
    title: z.string().optional(),
    description: z.string().optional(),
    createdAt: z.string().optional(),
    tags: z.array(z.string()).optional(),
    exchanges: z.array(rawExchangeSchema),
  }),
])

export type AnthropicExchange = z.input<typeof rawExchangeSchema>
export type AnthropicTranscript = z.input<typeof anthropicTranscriptSchema>

export interface ImportOptions {
  id?: string
  title?: string
  description?: string
  createdAt?: string
  tags?: string[]
  /** Default agent name when exchanges do not specify one. */
  agent?: string
}

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

type Block = z.infer<typeof looseBlock> & Record<string, unknown>

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function toJson(value: unknown): Json {
  if (value === undefined) return null
  return JSON.parse(JSON.stringify(value)) as Json
}

/** tool_result content can be a string or an array of content blocks. */
function toolResultOutput(content: unknown): Json {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const blocks = content as Block[]
    if (blocks.every((b) => b?.type === 'text')) return blocks.map((b) => str(b.text)).join('\n')
    return toJson(blocks)
  }
  return toJson(content)
}

function normalizeUsage(raw: z.infer<typeof rawUsageSchema> | undefined): Usage | undefined {
  if (!raw) return undefined
  return {
    inputTokens: raw.input_tokens,
    outputTokens: raw.output_tokens,
    cacheReadTokens: raw.cache_read_input_tokens ?? 0,
    cacheWriteTokens: raw.cache_creation_input_tokens ?? 0,
  }
}

function blockWeight(b: Block): number {
  if (b.type === 'text') return Math.max(1, str(b.text).length)
  if (b.type === 'thinking') return Math.max(1, str(b.thinking).length)
  if (b.type === 'tool_use' || b.type === 'server_tool_use')
    return Math.max(1, JSON.stringify(b.input ?? {}).length)
  return 1
}

/** Synthetic latency: ~600ms time-to-first-token + ~70 tokens/s output. */
export function estimateResponseMs(outputTokens: number): number {
  return Math.round(600 + outputTokens * 14)
}

const TOOL_GAP_MS = 350
const USER_GAP_MS = 1200

/* -------------------------------------------------------------------------- */
/*  Importer                                                                   */
/* -------------------------------------------------------------------------- */

export function importAnthropicTranscript(input: unknown, options: ImportOptions = {}): Trace {
  const parsed = anthropicTranscriptSchema.parse(input)
  const exchanges = Array.isArray(parsed) ? parsed : parsed.exchanges
  const header: {
    id?: string
    title?: string
    description?: string
    createdAt?: string
    tags?: string[]
  } = Array.isArray(parsed) ? {} : parsed
  if (exchanges.length === 0) throw new Error('Transcript has no exchanges')

  const steps: Step[] = []
  const toolNames = new Map<string, string>() // tool_use id -> name
  const toolCallStepIds = new Map<string, string>() // tool_use id -> step id
  const seenPerAgent = new Map<string, number>() // agent -> messages already emitted
  let clock = 0
  let seq = 0
  const nextId = () => `s${++seq}`
  let model = ''

  const emitUserMessage = (
    content: string | Block[],
    agent: string,
    at: number,
    gap: number,
  ): number => {
    const blocks: Block[] =
      typeof content === 'string' ? [{ type: 'text', text: content }] : (content as Block[])
    let t = at
    for (const block of blocks) {
      if (block.type === 'tool_result' || block.type.endsWith('_tool_result')) {
        const callId = str(block.tool_use_id)
        const name = toolNames.get(callId) ?? block.type.replace(/_tool_result$/, '')
        steps.push({
          id: nextId(),
          parentId: toolCallStepIds.get(callId),
          agent,
          kind: 'tool_result',
          startMs: t,
          durationMs: gap,
          tool: {
            name: name || 'tool',
            callId: callId || undefined,
            output: toolResultOutput(block.content),
            isError: block.is_error === true,
          },
        })
        t += gap
      } else if (block.type === 'text') {
        steps.push({
          id: nextId(),
          agent,
          kind: 'user',
          startMs: t,
          durationMs: 0,
          content: str(block.text),
        })
      }
    }
    return t
  }

  for (const ex of exchanges) {
    const agent = ex.agent ?? options.agent ?? 'agent'
    const exModel = ex.response?.model ?? ex.request.model ?? model
    if (!model && exModel) model = exModel

    // 1. New request messages (only those not yet emitted for this agent).
    const seen = seenPerAgent.get(agent) ?? 0
    const fresh = ex.request.messages.slice(seen)
    const lastResponseEnd = clock
    if (ex.startedAtMs !== undefined) clock = Math.max(clock, ex.startedAtMs)
    for (const msg of fresh) {
      if (msg.role !== 'user') continue
      const gap =
        ex.startedAtMs !== undefined
          ? Math.max(0, ex.startedAtMs - lastResponseEnd)
          : typeof msg.content === 'string'
            ? USER_GAP_MS
            : TOOL_GAP_MS
      const start = ex.startedAtMs !== undefined ? lastResponseEnd : clock
      const end = emitUserMessage(msg.content as string | Block[], agent, start, gap)
      clock = Math.max(clock, end)
    }
    // +1 accounts for the assistant message this response will become.
    seenPerAgent.set(agent, ex.request.messages.length + (ex.response ? 1 : 0))

    // 2. API error instead of a response.
    if (!ex.response) {
      const duration = ex.durationMs ?? 400
      steps.push({
        id: nextId(),
        agent,
        kind: 'error',
        startMs: clock,
        durationMs: duration,
        content: ex.error ? `**${ex.error.type}**: ${ex.error.message}` : 'Request failed',
        model: exModel || undefined,
      })
      clock += duration
      continue
    }

    // 3. Response content blocks, sharing the response latency by weight.
    const usage = normalizeUsage(ex.response.usage)
    const blocks = ex.response.content as Block[]
    const total = ex.durationMs ?? estimateResponseMs(usage?.outputTokens ?? 0)
    const weights = blocks.map(blockWeight)
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1
    let usageAttached = false
    blocks.forEach((block, i) => {
      const duration = Math.round((total * (weights[i] ?? 1)) / weightSum)
      const base = {
        id: nextId(),
        agent,
        startMs: clock,
        durationMs: duration,
        model: exModel || undefined,
      }
      let step: Step | undefined
      if (block.type === 'text') {
        step = { ...base, kind: 'assistant', content: str(block.text) }
      } else if (block.type === 'thinking' || block.type === 'redacted_thinking') {
        step = {
          ...base,
          kind: 'thinking',
          content: block.type === 'thinking' ? str(block.thinking) : '_[redacted thinking]_',
        }
      } else if (block.type === 'tool_use' || block.type === 'server_tool_use') {
        const callId = str(block.id)
        const name = str(block.name) || 'tool'
        toolNames.set(callId, name)
        toolCallStepIds.set(callId, base.id)
        step = {
          ...base,
          kind: 'tool_call',
          tool: { name, callId: callId || undefined, input: toJson(block.input), isError: false },
        }
      } else if (block.type.endsWith('_tool_result')) {
        // Server tools return results inline in the assistant turn.
        const callId = str(block.tool_use_id)
        step = {
          ...base,
          kind: 'tool_result',
          parentId: toolCallStepIds.get(callId),
          tool: {
            name: toolNames.get(callId) ?? block.type.replace(/_tool_result$/, ''),
            callId: callId || undefined,
            output: toolResultOutput(block.content),
            isError: false,
          },
        }
      }
      if (!step) return
      if (usage && !usageAttached) {
        step.usage = usage
        usageAttached = true
      }
      steps.push(step)
      clock += duration
    })
    if (usage && !usageAttached) {
      // Empty response (e.g. max_tokens with no content): keep the usage.
      steps.push({
        id: nextId(),
        agent,
        kind: 'assistant',
        startMs: clock,
        durationMs: total,
        content: '',
        usage,
        model: exModel || undefined,
      })
      clock += total
    }
  }

  return parseTrace({
    schemaVersion: SCHEMA_VERSION,
    id: options.id ?? header.id ?? `import-${Date.now().toString(36)}`,
    title: options.title ?? header.title ?? 'Imported transcript',
    description: options.description ?? header.description ?? '',
    model: model || 'unknown',
    createdAt: options.createdAt ?? header.createdAt ?? new Date().toISOString(),
    tags: options.tags ?? header.tags ?? ['imported'],
    steps,
    meta: { source: 'anthropic-messages', exchanges: exchanges.length },
  })
}
