import type { Timeline } from '@/core/playback/timeline'
import type { Step, Usage } from '@/core/trace/schema'
import { addUsage, EMPTY_USAGE, stepEndMs, totalTokens } from '@/core/trace/utils'
import { addCost, uncachedCost, ZERO_COST, type CostBreakdown } from '@/core/pricing'

/** Pure analytics over a precomputed timeline. Everything here is unit-tested. */

export interface Interval {
  start: number
  end: number
}

/** Total length of the union of intervals (overlaps counted once). */
export function unionLength(intervals: readonly Interval[]): number {
  const sorted = intervals.filter((i) => i.end > i.start).sort((a, b) => a.start - b.start)
  let total = 0
  let curStart = -Infinity
  let curEnd = -Infinity
  for (const i of sorted) {
    if (i.start > curEnd) {
      if (curEnd > curStart) total += curEnd - curStart
      curStart = i.start
      curEnd = i.end
    } else curEnd = Math.max(curEnd, i.end)
  }
  if (curEnd > curStart) total += curEnd - curStart
  return total
}

export interface Quantiles {
  min: number
  q1: number
  median: number
  q3: number
  max: number
  mean: number
}

/** Quantiles with linear interpolation (R-7 / numpy default). */
export function quantile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN
  const h = (sorted.length - 1) * p
  const lo = Math.floor(h)
  const hi = Math.ceil(h)
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (h - lo)
}

export function quantiles(values: readonly number[]): Quantiles {
  const s = [...values].sort((a, b) => a - b)
  return {
    min: s[0] ?? NaN,
    q1: quantile(s, 0.25),
    median: quantile(s, 0.5),
    q3: quantile(s, 0.75),
    max: s[s.length - 1] ?? NaN,
    mean: s.length ? s.reduce((a, b) => a + b, 0) / s.length : NaN,
  }
}

export interface Bin {
  x0: number
  x1: number
  count: number
}

const NICE_EDGES = [1, 2, 5]

/**
 * Logarithmic "nice" bins (…, 100ms, 200ms, 500ms, 1s, 2s, 5s, …) covering all values.
 * Latencies span orders of magnitude, so linear bins would put almost everything in one bar.
 */
export function logBins(values: readonly number[], minEdge = 10): Bin[] {
  const positive = values.map((v) => Math.max(v, minEdge / 2))
  if (positive.length === 0) return []
  const lo = Math.min(...positive)
  const hi = Math.max(...positive)
  const edges: number[] = []
  let pow = 10 ** Math.floor(Math.log10(lo))
  outer: for (;;) {
    for (const n of NICE_EDGES) {
      const e = n * pow
      if (e > hi) {
        edges.push(e)
        break outer
      }
      if (e <= lo) edges.length = 0
      edges.push(e)
    }
    pow *= 10
  }
  const bins: Bin[] = []
  for (let i = 0; i < edges.length - 1; i++) bins.push({ x0: edges[i]!, x1: edges[i + 1]!, count: 0 })
  for (const v of positive) {
    const b = bins.find((bin) => v >= bin.x0 && v < bin.x1) ?? bins[bins.length - 1]
    if (b) b.count++
  }
  return bins
}

export interface AgentMetrics {
  agent: string
  steps: number
  usage: Usage
  tokens: number
  cost: number
  /** Wall time between the agent's first start and last end. */
  spanMs: number
  /** Time the agent was busy (union of its step intervals). */
  busyMs: number
  toolCalls: number
  errors: number
}

export interface ToolMetrics {
  name: string
  calls: number
  errors: number
  /** Latency of each completed call with a measurable duration (tool result duration), ms. */
  latencies: number[]
  totalMs: number
  /** Union of this tool's execution intervals. */
  busyMs: number
  stats: Quantiles
}

export interface TraceMetrics {
  wallMs: number
  steps: number
  cost: CostBreakdown
  usage: Usage
  tokens: number
  /** What the same usage would have cost without prompt caching. */
  uncachedCost: number
  cacheSaved: number
  /** cacheSaved / uncachedCost. */
  cacheSavedRatio: number
  /** Cache reads / all input-side tokens. */
  cacheHitRate: number
  /** Sum of tool execution durations (can exceed wall time when tools run in parallel). */
  toolTimeMs: number
  /** Wall time during which at least one tool was running. */
  toolBusyMs: number
  /** Sum of model step durations (thinking, text, tool-call generation). */
  modelTimeMs: number
  thinkingMs: number
  toolCalls: number
  toolResults: number
  failedToolResults: number
  errorSteps: number
  /** Failed tool results + error steps over tool results + error steps. */
  errorRate: number
  agents: AgentMetrics[]
  tools: ToolMetrics[]
  /** Cost per model id. */
  models: { model: string; cost: number; steps: number }[]
}

const isError = (s: Step) => s.kind === 'error' || !!s.tool?.isError

export function computeMetrics(timeline: Timeline): TraceMetrics {
  const { steps, stepCosts, trace } = timeline
  let usage: Usage = { ...EMPTY_USAGE }
  let cost: CostBreakdown = { ...ZERO_COST }
  let uncached = 0
  let toolTimeMs = 0
  let modelTimeMs = 0
  let thinkingMs = 0
  let toolCalls = 0
  let toolResults = 0
  let failed = 0
  let errorSteps = 0
  const agents = new Map<string, AgentMetrics & { intervals: Interval[]; first: number; last: number }>()
  const tools = new Map<string, { calls: number; errors: number; latencies: number[]; intervals: Interval[] }>()
  const models = new Map<string, { cost: number; steps: number }>()
  const toolIntervals: Interval[] = []

  steps.forEach((s, i) => {
    const c = stepCosts[i] ?? ZERO_COST
    usage = addUsage(usage, s.usage)
    cost = addCost(cost, c)
    const model = s.model ?? trace.model
    if (s.usage) {
      uncached += uncachedCost(s.usage, model)
      const m = models.get(model) ?? { cost: 0, steps: 0 }
      m.cost += c.total
      m.steps++
      models.set(model, m)
    }
    const a =
      agents.get(s.agent) ??
      {
        agent: s.agent,
        steps: 0,
        usage: { ...EMPTY_USAGE },
        tokens: 0,
        cost: 0,
        spanMs: 0,
        busyMs: 0,
        toolCalls: 0,
        errors: 0,
        intervals: [],
        first: Infinity,
        last: -Infinity,
      }
    a.steps++
    a.usage = addUsage(a.usage, s.usage)
    a.cost += c.total
    a.intervals.push({ start: s.startMs, end: stepEndMs(s) })
    a.first = Math.min(a.first, s.startMs)
    a.last = Math.max(a.last, stepEndMs(s))
    if (s.kind === 'tool_call') a.toolCalls++
    if (isError(s)) a.errors++
    agents.set(s.agent, a)

    if (s.kind === 'thinking') thinkingMs += s.durationMs
    if (s.kind === 'thinking' || s.kind === 'assistant' || s.kind === 'tool_call') modelTimeMs += s.durationMs
    if (s.kind === 'tool_call') {
      toolCalls++
      const name = s.tool?.name ?? 'tool'
      const t = tools.get(name) ?? { calls: 0, errors: 0, latencies: [], intervals: [] }
      t.calls++
      tools.set(name, t)
    }
    if (s.kind === 'tool_result') {
      toolResults++
      toolTimeMs += s.durationMs
      const interval = { start: s.startMs, end: stepEndMs(s) }
      toolIntervals.push(interval)
      const name = s.tool?.name ?? 'tool'
      const t = tools.get(name) ?? { calls: 0, errors: 0, latencies: [], intervals: [] }
      // Instantaneous results (e.g. a subagent hand-off) have no measurable latency.
      if (s.durationMs > 0) t.latencies.push(s.durationMs)
      t.intervals.push(interval)
      if (s.tool?.isError) {
        t.errors++
        failed++
      }
      tools.set(name, t)
    }
    if (s.kind === 'error') errorSteps++
  })

  const inputSide = usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
  const saved = uncached - cost.total
  return {
    wallMs: timeline.durationMs,
    steps: steps.length,
    cost,
    usage,
    tokens: totalTokens(usage),
    uncachedCost: uncached,
    cacheSaved: saved,
    cacheSavedRatio: uncached > 0 ? saved / uncached : 0,
    cacheHitRate: inputSide > 0 ? usage.cacheReadTokens / inputSide : 0,
    toolTimeMs,
    toolBusyMs: unionLength(toolIntervals),
    modelTimeMs,
    thinkingMs,
    toolCalls,
    toolResults,
    failedToolResults: failed,
    errorSteps,
    errorRate:
      toolResults + errorSteps > 0 ? (failed + errorSteps) / (toolResults + errorSteps) : 0,
    agents: [...agents.values()].map(({ intervals, first, last, ...a }) => ({
      ...a,
      tokens: totalTokens(a.usage),
      spanMs: Math.max(0, last - first),
      busyMs: unionLength(intervals),
    })),
    tools: [...tools.entries()]
      .map(([name, t]) => ({
        name,
        calls: t.calls,
        errors: t.errors,
        latencies: t.latencies,
        totalMs: t.latencies.reduce((a, b) => a + b, 0),
        busyMs: unionLength(t.intervals),
        stats: quantiles(t.latencies),
      }))
      .sort((a, b) => b.busyMs - a.busyMs),
    models: [...models.entries()]
      .map(([model, m]) => ({ model, ...m }))
      .sort((a, b) => b.cost - a.cost),
  }
}

export interface SeriesPoint {
  t: number
  v: number
}

/** Step-after cumulative series (value after each step starts), from 0 to the end of the run. */
export function cumulativeSeries(
  timeline: Pick<Timeline, 'steps' | 'cumulative' | 'durationMs'>,
  pick: (c: Timeline['cumulative'][number]) => number,
): SeriesPoint[] {
  const pts: SeriesPoint[] = [{ t: 0, v: 0 }]
  timeline.steps.forEach((s, i) => {
    const v = pick(timeline.cumulative[i]!)
    const last = pts[pts.length - 1]!
    if (last.t === s.startMs) last.v = v
    else if (v !== last.v) pts.push({ t: s.startMs, v })
  })
  const end = pts[pts.length - 1]!
  if (end.t < timeline.durationMs) pts.push({ t: timeline.durationMs, v: end.v })
  return pts
}

/** Value of a step-after series at time t. */
export function valueAt(points: readonly SeriesPoint[], t: number): number {
  let lo = 0
  let hi = points.length - 1
  let ans = 0
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (points[mid]!.t <= t) {
      ans = points[mid]!.v
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans
}

export interface RankedStep {
  step: Step
  value: number
}

/** Top-N steps by a numeric key (ties keep chronological order). */
export function topSteps(
  timeline: Pick<Timeline, 'steps' | 'stepCosts'>,
  by: 'duration' | 'cost',
  n = 5,
): RankedStep[] {
  return timeline.steps
    .map((step, i) => ({
      step,
      value: by === 'duration' ? step.durationMs : (timeline.stepCosts[i]?.total ?? 0),
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, n)
}
