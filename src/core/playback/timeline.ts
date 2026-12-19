import type { Step, Trace, Usage } from '@/core/trace/schema'
import { addUsage, EMPTY_USAGE, sortSteps, stepEndMs, totalTokens } from '@/core/trace/utils'
import { addCost, costForStep, ZERO_COST, type CostBreakdown } from '@/core/pricing/cost'

/**
 * A precomputed, immutable view of a trace optimised for playback queries.
 * All lookups by time are O(log n).
 */
export interface Timeline {
  trace: Trace
  /** Steps in chronological order (by startMs, stable). */
  steps: readonly Step[]
  /** `startMs` of each step, ascending; parallel to `steps`. */
  starts: readonly number[]
  /** Map step id -> index in `steps`. */
  indexById: ReadonlyMap<string, number>
  /** Cost of each step (parallel to `steps`). */
  stepCosts: readonly CostBreakdown[]
  /** Running totals after including step i (parallel to `steps`). */
  cumulative: readonly RunningTotals[]
  /** End of the last step to finish. */
  durationMs: number
}

export interface RunningTotals {
  usage: Usage
  tokens: number
  cost: CostBreakdown
  /** Number of steps included. */
  steps: number
  toolCalls: number
  errors: number
}

export const EMPTY_TOTALS: Readonly<RunningTotals> = Object.freeze({
  usage: { ...EMPTY_USAGE },
  tokens: 0,
  cost: { ...ZERO_COST },
  steps: 0,
  toolCalls: 0,
  errors: 0,
})

export function buildTimeline(trace: Trace): Timeline {
  const steps = sortSteps(trace.steps)
  const indexById = new Map<string, number>()
  const stepCosts: CostBreakdown[] = []
  const cumulative: RunningTotals[] = []
  let acc: RunningTotals = { ...EMPTY_TOTALS, usage: { ...EMPTY_USAGE }, cost: { ...ZERO_COST } }
  let durationMs = 0
  steps.forEach((step, i) => {
    indexById.set(step.id, i)
    const cost = costForStep(step, trace.model)
    stepCosts.push(cost)
    const usage = addUsage(acc.usage, step.usage)
    acc = {
      usage,
      tokens: totalTokens(usage),
      cost: addCost(acc.cost, cost),
      steps: acc.steps + 1,
      toolCalls: acc.toolCalls + (step.kind === 'tool_call' ? 1 : 0),
      errors: acc.errors + (step.kind === 'error' || step.tool?.isError ? 1 : 0),
    }
    cumulative.push(acc)
    durationMs = Math.max(durationMs, stepEndMs(step))
  })
  return {
    trace,
    steps,
    starts: steps.map((s) => s.startMs),
    indexById,
    stepCosts,
    cumulative,
    durationMs,
  }
}

/** Index of the last step with `startMs <= t`, or -1 if none has started. */
export function cursorAt(timeline: Pick<Timeline, 'starts'>, timeMs: number): number {
  const { starts } = timeline
  let lo = 0
  let hi = starts.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if ((starts[mid] ?? Infinity) <= timeMs) {
      ans = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return ans
}

/** Steps that have started at time t (chronological). */
export function visibleStepsAt(timeline: Timeline, timeMs: number): readonly Step[] {
  return timeline.steps.slice(0, cursorAt(timeline, timeMs) + 1)
}

/** Steps whose [start, end) interval contains t, i.e. "in flight". */
export function activeStepsAt(timeline: Timeline, timeMs: number): Step[] {
  const upto = cursorAt(timeline, timeMs)
  const out: Step[] = []
  for (let i = 0; i <= upto; i++) {
    const s = timeline.steps[i]!
    if (timeMs < stepEndMs(s) || (s.durationMs === 0 && s.startMs === timeMs)) out.push(s)
  }
  return out
}

/** Running totals (tokens, cost, counts) of all steps started by time t. */
export function totalsAt(timeline: Timeline, timeMs: number): RunningTotals {
  const i = cursorAt(timeline, timeMs)
  return i < 0 ? EMPTY_TOTALS : timeline.cumulative[i]!
}

/** Totals for the whole trace. */
export function finalTotals(timeline: Timeline): RunningTotals {
  return timeline.cumulative[timeline.cumulative.length - 1] ?? EMPTY_TOTALS
}
