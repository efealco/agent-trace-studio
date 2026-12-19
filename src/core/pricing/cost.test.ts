import { describe, expect, it } from 'vitest'
import {
  costForStep,
  costForTrace,
  costForUsage,
  getModelPrice,
  uncachedCost,
  addCost,
  ZERO_COST,
} from './cost'
import { CACHE_WRITE_MULTIPLIER, MODEL_PRICES } from './prices'

const M = 1_000_000

describe('pricing', () => {
  it('has the expected price table', () => {
    expect(MODEL_PRICES['claude-opus-5-5']).toMatchObject({ input: 4, output: 20, cacheRead: 0.2 })
    expect(MODEL_PRICES['claude-sonnet-5-5']).toMatchObject({
      input: 2,
      output: 10,
      cacheRead: 0.1,
    })
    expect(MODEL_PRICES['claude-haiku-5-5']).toMatchObject({ input: 0.1, output: 0.5 })
    expect(MODEL_PRICES['claude-fable-5-2']).toMatchObject({ input: 8, output: 40, cacheRead: 0.2 })
    expect(CACHE_WRITE_MULTIPLIER).toBe(1.25)
  })

  it('resolves snapshots and suffixes by prefix', () => {
    expect(getModelPrice('claude-opus-5-5-20261101')?.input).toBe(4)
    expect(getModelPrice('Claude-Sonnet-5-5[1m]')?.input).toBe(2)
    expect(getModelPrice('gpt-x')).toBeUndefined()
    expect(getModelPrice(undefined)).toBeUndefined()
  })

  it('computes per-category costs', () => {
    const c = costForUsage(
      { inputTokens: M, outputTokens: M, cacheReadTokens: M, cacheWriteTokens: M },
      'claude-opus-5-5',
    )
    expect(c.input).toBeCloseTo(4)
    expect(c.output).toBeCloseTo(20)
    expect(c.cacheRead).toBeCloseTo(0.2)
    expect(c.cacheWrite).toBeCloseTo(5)
    expect(c.total).toBeCloseTo(29.2)
  })

  it('treats missing usage or unknown models as zero', () => {
    expect(costForUsage(undefined, 'claude-opus-5-5')).toEqual(ZERO_COST)
    expect(costForUsage({ inputTokens: 10 }, 'unknown')).toEqual(ZERO_COST)
    expect(costForUsage({}, 'claude-haiku-5-5').total).toBe(0)
  })

  it('prefers step model over trace model', () => {
    const usage = { inputTokens: M, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
    expect(costForStep({ usage, model: 'claude-haiku-5-5' }, 'claude-opus-5-5').total).toBeCloseTo(
      0.1,
    )
    expect(costForStep({ usage }, 'claude-opus-5-5').total).toBeCloseTo(4)
  })

  it('sums a trace', () => {
    const u = { inputTokens: M, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
    const total = costForTrace({
      model: 'claude-sonnet-5-5',
      steps: [{ usage: u }, { usage: u, model: 'claude-fable-5-2' }, {}] as never,
    })
    expect(total.total).toBeCloseTo(10)
    expect(addCost(ZERO_COST, total).total).toBeCloseTo(10)
  })

  it('computes the uncached counterfactual', () => {
    expect(
      uncachedCost(
        { inputTokens: 0, outputTokens: 0, cacheReadTokens: M, cacheWriteTokens: M },
        'claude-opus-5-5',
      ),
    ).toBeCloseTo(8)
    expect(uncachedCost({ cacheReadTokens: M }, 'claude-opus-5-5')).toBeCloseTo(4)
    expect(uncachedCost(undefined, 'claude-opus-5-5')).toBe(0)
  })
})
