import type Anthropic from '@anthropic-ai/sdk'
import { SCHEMA_VERSION, type Json, type Step, type Trace, type Usage } from '@/core/trace/schema'

/**
 * TraceRecorder turns a live agent run into a normalized `Trace`, as it
 * happens. It consumes the raw Messages API stream events of each turn
 * (`message_start`, `content_block_*`, `message_delta`), plus tool results and
 * errors reported by the loop, and keeps an immutable list of steps with real
 * wall-clock timings (ms since the run started).
 *
 * Each mutation replaces the affected step object, so consecutive snapshots
 * share unchanged steps (cheap for React memoization). Usage is attached to
 * the first step of each response, as the importer does; while a response is
 * streaming its output tokens are estimated (~4 chars per token) and replaced
 * by the real count from `message_delta` / the final message.
 */
export type StreamEvent = Anthropic.RawMessageStreamEvent

export type RunStatus = 'running' | 'completed' | 'stopped' | 'error' | 'max_iterations' | 'refused'

export interface RecorderOptions {
  id: string
  title: string
  description?: string
  model: string
  tags?: string[]
  meta?: Record<string, Json>
  agent?: string
  /** Monotonic clock in ms (performance.now by default). */
  now?: () => number
  /** Wall-clock creation time (defaults to now). */
  createdAt?: string
}

interface BlockState {
  stepId: string
  type: 'text' | 'thinking' | 'redacted_thinking' | 'tool_use'
  json: string
  open: boolean
}

interface TurnState {
  iteration: number
  requestMs: number
  firstEventMs: number | null
  blocks: Map<number, BlockState>
  usage: Usage | null
  usageStepId: string | null
  outputReported: boolean
  streamedChars: number
  stopReason: string | null
}

export interface TurnSummary {
  iteration: number
  requestMs: number
  ttftMs: number | null
  durationMs: number
  stopReason: string | null
  stepIds: string[]
}

const ZERO_USAGE: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
}

export function usageFromApi(u: Partial<Anthropic.Usage> | null | undefined): Usage {
  return {
    inputTokens: u?.input_tokens ?? 0,
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: u?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u?.cache_creation_input_tokens ?? 0,
  }
}

export class TraceRecorder {
  private readonly steps: Step[] = []
  private readonly index = new Map<string, number>()
  private readonly callSteps = new Map<string, string>()
  private readonly partials = new Map<string, string>()
  private readonly turns: TurnSummary[] = []
  private readonly now: () => number
  private readonly t0: number
  private readonly agent: string
  private seq = 0
  private turn: TurnState | null = null
  private meta: Record<string, Json>
  private status: RunStatus = 'running'
  private endedAtMs: number | null = null
  private version = 0
  readonly createdAt: string

  constructor(private readonly opts: RecorderOptions) {
    this.now = opts.now ?? (() => performance.now())
    this.t0 = this.now()
    this.agent = opts.agent ?? 'agent'
    this.meta = { ...opts.meta }
    this.createdAt = opts.createdAt ?? new Date().toISOString()
  }

  /* ------------------------------------------------------------- helpers */

  /** Milliseconds since the run started. */
  elapsed(): number {
    return Math.max(0, Math.round(this.now() - this.t0))
  }

  /** Increments on every change; handy for cheap change detection. */
  get revision(): number {
    return this.version
  }

  get runStatus(): RunStatus {
    return this.status
  }

  private push(step: Step): Step {
    this.index.set(step.id, this.steps.length)
    this.steps.push(step)
    this.version++
    return step
  }

  private patch(id: string, fn: (s: Step) => Step): void {
    const i = this.index.get(id)
    if (i === undefined) return
    this.steps[i] = fn(this.steps[i]!)
    this.version++
  }

  private nextId(): string {
    return `s${++this.seq}`
  }

  getStep(id: string): Step | undefined {
    const i = this.index.get(id)
    return i === undefined ? undefined : this.steps[i]
  }

  /** Raw (possibly incomplete) JSON streamed so far for an open tool_use step. */
  partialInput(stepId: string): string | undefined {
    return this.partials.get(stepId)
  }

  /** Step ids still streaming. */
  openStepIds(): string[] {
    if (!this.turn) return []
    return [...this.turn.blocks.values()].filter((b) => b.open).map((b) => b.stepId)
  }

  callStepId(callId: string): string | undefined {
    return this.callSteps.get(callId)
  }

  setMeta(patch: Record<string, Json>): void {
    this.meta = { ...this.meta, ...patch }
    this.version++
  }

  /* -------------------------------------------------------------- events */

  user(text: string): Step {
    return this.push({
      id: this.nextId(),
      agent: this.agent,
      kind: 'user',
      startMs: this.elapsed(),
      durationMs: 0,
      content: text,
    })
  }

  beginTurn(iteration: number): void {
    if (this.turn) this.closeTurn(null)
    this.turn = {
      iteration,
      requestMs: this.elapsed(),
      firstEventMs: null,
      blocks: new Map(),
      usage: null,
      usageStepId: null,
      outputReported: false,
      streamedChars: 0,
      stopReason: null,
    }
    this.version++
  }

  /** Feed one raw stream event of the current turn. */
  onEvent(event: StreamEvent): void {
    const turn = this.turn
    if (!turn) return
    const t = this.elapsed()
    turn.firstEventMs ??= t

    switch (event.type) {
      case 'message_start': {
        turn.usage = usageFromApi(event.message.usage)
        this.applyUsage()
        break
      }
      case 'content_block_start': {
        const block = event.content_block
        let step: Step | null = null
        const base = { id: this.nextId(), agent: this.agent, startMs: t, durationMs: 0 }
        if (block.type === 'text') {
          step = { ...base, kind: 'assistant', content: block.text ?? '' }
        } else if (block.type === 'thinking') {
          step = { ...base, kind: 'thinking', content: block.thinking ?? '' }
        } else if (block.type === 'redacted_thinking') {
          step = { ...base, kind: 'thinking', content: '_Redacted thinking_' }
        } else if (block.type === 'tool_use') {
          step = {
            ...base,
            kind: 'tool_call',
            tool: { name: block.name, callId: block.id, input: {}, isError: false },
          }
          this.callSteps.set(block.id, step.id)
          this.partials.set(step.id, '')
        }
        if (!step) break // server-side / unknown blocks are not part of this toolset
        this.push(step)
        turn.blocks.set(event.index, {
          stepId: step.id,
          type: block.type as BlockState['type'],
          json: '',
          open: true,
        })
        if (!turn.usageStepId) {
          turn.usageStepId = step.id
          this.applyUsage()
        }
        break
      }
      case 'content_block_delta': {
        const b = turn.blocks.get(event.index)
        if (!b) break
        const d = event.delta
        if (d.type === 'text_delta') {
          turn.streamedChars += d.text.length
          this.patch(b.stepId, (s) => ({
            ...s,
            content: (s.content ?? '') + d.text,
            durationMs: t - s.startMs,
          }))
        } else if (d.type === 'thinking_delta') {
          turn.streamedChars += d.thinking.length
          this.patch(b.stepId, (s) => ({
            ...s,
            content: (s.content ?? '') + d.thinking,
            durationMs: t - s.startMs,
          }))
        } else if (d.type === 'input_json_delta') {
          b.json += d.partial_json
          turn.streamedChars += d.partial_json.length
          this.partials.set(b.stepId, b.json)
          this.patch(b.stepId, (s) => ({ ...s, durationMs: t - s.startMs }))
        } else {
          break // signature / citations deltas carry nothing to display
        }
        if (!turn.outputReported) this.applyUsage()
        break
      }
      case 'content_block_stop': {
        const b = turn.blocks.get(event.index)
        if (!b) break
        b.open = false
        this.patch(b.stepId, (s) => {
          const next: Step = { ...s, durationMs: t - s.startMs }
          if (b.type === 'tool_use' && s.tool) {
            next.tool = { ...s.tool, input: parseJsonLoose(b.json) }
          }
          return next
        })
        if (b.type === 'tool_use') this.partials.delete(b.stepId)
        break
      }
      case 'message_delta': {
        turn.stopReason = event.delta.stop_reason ?? turn.stopReason
        const u = event.usage
        const prev = turn.usage ?? { ...ZERO_USAGE }
        turn.usage = {
          inputTokens: u.input_tokens ?? prev.inputTokens,
          outputTokens: u.output_tokens ?? prev.outputTokens,
          cacheReadTokens: u.cache_read_input_tokens ?? prev.cacheReadTokens,
          cacheWriteTokens: u.cache_creation_input_tokens ?? prev.cacheWriteTokens,
        }
        turn.outputReported = true
        this.applyUsage()
        break
      }
      case 'message_stop':
        break
    }
  }

  /** Usage for the current turn, with output estimated until reported. */
  private applyUsage(): void {
    const turn = this.turn
    if (!turn?.usage || !turn.usageStepId) return
    const usage: Usage = turn.outputReported
      ? turn.usage
      : {
          ...turn.usage,
          outputTokens: Math.max(turn.usage.outputTokens, Math.round(turn.streamedChars / 4)),
        }
    this.patch(turn.usageStepId, (s) => ({ ...s, usage }))
  }

  /**
   * Finish the turn with the SDK's final message: block contents, tool inputs
   * and usage are reconciled with it (the source of truth).
   */
  endTurn(message: Anthropic.Message): TurnSummary {
    const turn = this.turn
    if (!turn) throw new Error('endTurn called without beginTurn')
    const t = this.elapsed()
    message.content.forEach((block, i) => {
      const b = turn.blocks.get(i)
      if (!b) return
      this.patch(b.stepId, (s) => {
        const next: Step = { ...s, durationMs: b.open ? t - s.startMs : s.durationMs }
        if (block.type === 'text') next.content = block.text
        else if (block.type === 'thinking') next.content = block.thinking
        else if (block.type === 'tool_use' && s.tool) {
          next.tool = { ...s.tool, name: block.name, callId: block.id, input: toJson(block.input) }
        }
        return next
      })
      b.open = false
      this.partials.delete(b.stepId)
    })
    turn.usage = usageFromApi(message.usage)
    turn.outputReported = true
    turn.stopReason = message.stop_reason ?? turn.stopReason
    this.applyUsage()
    return this.closeTurn(t)
  }

  /** Close an interrupted turn (abort / stream error), keeping what streamed. */
  abortTurn(): TurnSummary | null {
    if (!this.turn) return null
    return this.closeTurn(this.elapsed())
  }

  private closeTurn(t: number | null): TurnSummary {
    const turn = this.turn!
    const end = t ?? this.elapsed()
    for (const b of turn.blocks.values()) {
      if (!b.open) continue
      b.open = false
      this.patch(b.stepId, (s) => {
        const next: Step = { ...s, durationMs: end - s.startMs }
        if (b.type === 'tool_use' && s.tool)
          next.tool = { ...s.tool, input: parseJsonLoose(b.json) }
        return next
      })
      this.partials.delete(b.stepId)
    }
    this.applyUsage()
    const summary: TurnSummary = {
      iteration: turn.iteration,
      requestMs: turn.requestMs,
      ttftMs: turn.firstEventMs === null ? null : turn.firstEventMs - turn.requestMs,
      durationMs: end - turn.requestMs,
      stopReason: turn.stopReason,
      stepIds: [...turn.blocks.values()].map((b) => b.stepId),
    }
    this.turns.push(summary)
    this.turn = null
    this.version++
    return summary
  }

  /** Record a tool result, parented to its tool_call step. */
  toolResult(r: {
    callId: string
    name: string
    output: Json
    isError: boolean
    startMs: number
    durationMs: number
  }): Step {
    return this.push({
      id: this.nextId(),
      parentId: this.callSteps.get(r.callId),
      agent: this.agent,
      kind: 'tool_result',
      startMs: r.startMs,
      durationMs: Math.max(0, r.durationMs),
      tool: { name: r.name, callId: r.callId, output: r.output, isError: r.isError },
    })
  }

  error(content: string, startMs = this.elapsed()): Step {
    return this.push({
      id: this.nextId(),
      agent: this.agent,
      kind: 'error',
      startMs,
      durationMs: 0,
      content,
    })
  }

  finish(status: Exclude<RunStatus, 'running'>): void {
    if (this.turn) this.closeTurn(null)
    this.status = status
    this.endedAtMs = this.elapsed()
    this.version++
  }

  /* ------------------------------------------------------------ snapshot */

  snapshot(): Trace {
    const t = this.elapsed()
    const open = new Set(this.openStepIds())
    const steps = open.size
      ? this.steps.map((s) =>
          open.has(s.id) ? { ...s, durationMs: Math.max(s.durationMs, t - s.startMs) } : s,
        )
      : [...this.steps]
    return {
      schemaVersion: SCHEMA_VERSION,
      id: this.opts.id,
      title: this.opts.title,
      description: this.opts.description ?? '',
      model: this.opts.model,
      createdAt: this.createdAt,
      tags: this.opts.tags ?? [],
      steps,
      meta: {
        ...this.meta,
        status: this.status,
        iterations: this.turns.length,
        elapsedMs: this.endedAtMs ?? t,
        turns: this.turns.map((s) => ({
          iteration: s.iteration,
          requestMs: s.requestMs,
          ttftMs: s.ttftMs,
          durationMs: s.durationMs,
          stopReason: s.stopReason,
        })),
      },
    }
  }
}

/** JSON.parse that never throws (partial / invalid input is kept as a string). */
export function parseJsonLoose(text: string): Json {
  if (!text.trim()) return {}
  try {
    return JSON.parse(text) as Json
  } catch {
    return text
  }
}

function toJson(value: unknown): Json {
  try {
    return JSON.parse(JSON.stringify(value ?? null)) as Json
  } catch {
    return String(value)
  }
}
