import type { Step, Trace, Usage } from '@/core/trace/schema'
import { CACHE_WRITE_MULTIPLIER, MODEL_PRICES, type ModelPrice } from './prices'

export interface CostBreakdown {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  total: number
}

export const ZERO_COST: Readonly<CostBreakdown> = Object.freeze({
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  total: 0,
})

/**
 * Resolve a model id to its price. Accepts dated snapshots and suffixes
 * (`claude-opus-5-5-20261101`, `claude-opus-5-5[1m]`) by longest prefix match.
 */
export function getModelPrice(model: string | undefined): ModelPrice | undefined {
  if (!model) return undefined
  const id = model.toLowerCase().trim()
  if (id in MODEL_PRICES) return MODEL_PRICES[id as keyof typeof MODEL_PRICES]
  const match = Object.keys(MODEL_PRICES)
    .filter((key) => id.startsWith(key))
    .sort((a, b) => b.length - a.length)[0]
  return match ? MODEL_PRICES[match as keyof typeof MODEL_PRICES] : undefined
}

const PER_TOKEN = 1 / 1_000_000

/** Cost of a usage record for a model. Unknown models cost 0 (and are flagged by `getModelPrice`). */
export function costForUsage(
  usage: Partial<Usage> | undefined,
  model: string | undefined,
): CostBreakdown {
  const price = getModelPrice(model)
  if (!usage || !price) return { ...ZERO_COST }
  const input = (usage.inputTokens ?? 0) * price.input * PER_TOKEN
  const output = (usage.outputTokens ?? 0) * price.output * PER_TOKEN
  const cacheRead = (usage.cacheReadTokens ?? 0) * price.cacheRead * PER_TOKEN
  const cacheWrite =
    (usage.cacheWriteTokens ?? 0) * price.input * CACHE_WRITE_MULTIPLIER * PER_TOKEN
  return { input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite }
}

export function addCost(a: CostBreakdown, b: CostBreakdown): CostBreakdown {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    total: a.total + b.total,
  }
}

/** Cost of a single step; the step model wins over the trace default model. */
export function costForStep(
  step: Pick<Step, 'usage' | 'model'>,
  fallbackModel?: string,
): CostBreakdown {
  return costForUsage(step.usage, step.model ?? fallbackModel)
}

export function costForTrace(trace: Pick<Trace, 'steps' | 'model'>): CostBreakdown {
  return trace.steps.reduce((acc, s) => addCost(acc, costForStep(s, trace.model)), { ...ZERO_COST })
}

/** What the same usage would have cost with no prompt caching (cache reads billed as input). */
export function uncachedCost(usage: Partial<Usage> | undefined, model: string | undefined): number {
  if (!usage) return 0
  return costForUsage(
    {
      inputTokens:
        (usage.inputTokens ?? 0) + (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0),
      outputTokens: usage.outputTokens ?? 0,
    },
    model,
  ).total
}
