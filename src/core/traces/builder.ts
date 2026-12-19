import {
  SCHEMA_VERSION,
  type Json,
  type Step,
  type StepKind,
  type Trace,
  type Usage,
} from '@/core/trace/schema'
import { parseTrace } from '@/core/trace/validate'

/**
 * Small fluent DSL for authoring traces by hand (samples, fixtures, tests).
 *
 * It keeps a per-agent clock and a per-agent prompt-cache model so token
 * counts grow realistically: each model turn reads the previous context from
 * cache, writes the newly appended tokens, and pays full price only for a
 * small uncached tail.
 */
interface Shared {
  steps: Step[]
  seq: number
  idPrefix: string
}

export interface CallRef {
  stepId: string
  callId: string
  name: string
}

export interface StepOptions {
  usage?: Usage
  parentId?: string
  model?: string
}

export class TraceBuilder {
  /** Current time on this builder's clock (ms since trace start). */
  t: number
  /** Tokens currently in this agent's (cached) context window. */
  context: number
  private pendingUsage: Usage | undefined

  constructor(
    readonly agent: string,
    readonly model: string,
    opts: { startMs?: number; systemTokens?: number; shared?: Shared; parentId?: string } = {},
  ) {
    this.t = opts.startMs ?? 0
    this.context = opts.systemTokens ?? 3_200
    this.shared = opts.shared ?? { steps: [], seq: 0, idPrefix: 's' }
    this.defaultParent = opts.parentId
    this.firstTurn = true
  }

  private shared: Shared
  private defaultParent: string | undefined
  private firstTurn: boolean

  private nextId(): string {
    return `${this.shared.idPrefix}${++this.shared.seq}`
  }

  private push(
    kind: StepKind,
    durationMs: number,
    data: Partial<Step>,
    opts: StepOptions = {},
  ): Step {
    const usage = opts.usage ?? this.pendingUsage
    if (!opts.usage) this.pendingUsage = undefined
    const step: Step = {
      id: this.nextId(),
      agent: this.agent,
      kind,
      startMs: Math.round(this.t),
      durationMs: Math.round(durationMs),
      ...data,
      parentId: opts.parentId ?? data.parentId ?? this.defaultParent,
      ...(usage ? { usage } : {}),
      ...(usage || kind === 'assistant' || kind === 'thinking' || kind === 'tool_call'
        ? { model: opts.model ?? this.model }
        : {}),
    }
    this.shared.steps.push(step)
    this.t += durationMs
    return step
  }

  /** Default parentId for subsequent steps (e.g. a subagent's start step). */
  setParent(id: string | undefined): this {
    this.defaultParent = id
    return this
  }

  /** Advance this agent's clock. */
  wait(ms: number): this {
    this.t += ms
    return this
  }

  /**
   * Begin a model turn: computes cache-aware usage for the next model step.
   * `newTokens` is what was appended to the context since the last turn
   * (user text, tool results); `outputTokens` is what the model generates.
   */
  turn(newTokens: number, outputTokens: number): this {
    const uncached = Math.min(newTokens, 12 + (newTokens % 47))
    const usage: Usage = this.firstTurn
      ? {
          inputTokens: uncached,
          outputTokens,
          cacheReadTokens: 0,
          cacheWriteTokens: this.context + newTokens - uncached,
        }
      : {
          inputTokens: uncached,
          outputTokens,
          cacheReadTokens: this.context,
          cacheWriteTokens: newTokens - uncached,
        }
    this.firstTurn = false
    this.context += newTokens + outputTokens
    this.pendingUsage = usage
    return this
  }

  user(content: string, ms = 0): Step {
    return this.push('user', ms, { content })
  }

  thinking(content: string, ms: number, opts?: StepOptions): Step {
    return this.push('thinking', ms, { content }, opts)
  }

  say(content: string, ms: number, opts?: StepOptions): Step {
    return this.push('assistant', ms, { content }, opts)
  }

  call(name: string, input: Json, ms = 250, opts?: StepOptions): CallRef {
    const callId = `toolu_${this.shared.idPrefix}${(this.shared.seq + 1).toString(36).padStart(4, '0')}${name.length}`
    const step = this.push('tool_call', ms, { tool: { name, callId, input, isError: false } }, opts)
    return { stepId: step.id, callId, name }
  }

  result(call: CallRef, output: Json, ms: number, opts: { isError?: boolean } = {}): Step {
    return this.push('tool_result', ms, {
      parentId: call.stepId,
      tool: { name: call.name, callId: call.callId, output, isError: opts.isError ?? false },
    })
  }

  error(content: string, ms: number, opts?: StepOptions): Step {
    return this.push('error', ms, { content }, opts)
  }

  subagentStart(content: string, opts?: StepOptions): Step {
    return this.push('subagent_start', 0, { content }, opts)
  }

  subagentEnd(content: string, opts?: StepOptions): Step {
    return this.push('subagent_end', 0, { content }, opts)
  }

  /** Create a builder for another agent that shares step storage and ids. */
  fork(
    agent: string,
    opts: { model?: string; startMs?: number; systemTokens?: number; parentId?: string } = {},
  ): TraceBuilder {
    return new TraceBuilder(agent, opts.model ?? this.model, {
      startMs: opts.startMs ?? this.t,
      systemTokens: opts.systemTokens,
      shared: this.shared,
      parentId: opts.parentId,
    })
  }

  get steps(): readonly Step[] {
    return this.shared.steps
  }

  build(header: {
    id: string
    title: string
    description: string
    createdAt: string
    tags: string[]
    meta?: Record<string, Json>
  }): Trace {
    return parseTrace({
      schemaVersion: SCHEMA_VERSION,
      model: this.model,
      ...header,
      steps: this.shared.steps,
      meta: header.meta ?? {},
    })
  }
}
