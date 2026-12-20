import { buildTimeline } from '@/core/playback/timeline'
import { getSampleTraces } from '@/core/traces/samples'
import { TraceBuilder } from '@/core/traces/builder'
import {
  computeMetrics,
  cumulativeSeries,
  logBins,
  quantile,
  quantiles,
  topSteps,
  unionLength,
  valueAt,
} from './metrics'
import { formatMsShort, niceTicks } from './scales'
import { computeInsights, detectRetries } from './insights'

const sample = (id: string) => getSampleTraces().find((t) => t.id === id)!

describe('unionLength', () => {
  it('counts overlaps once', () => {
    expect(unionLength([])).toBe(0)
    expect(
      unionLength([
        { start: 0, end: 10 },
        { start: 5, end: 15 },
        { start: 20, end: 25 },
        { start: 21, end: 22 },
        { start: 30, end: 30 },
      ]),
    ).toBe(20)
  })
})

describe('quantiles', () => {
  it('interpolates linearly', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5)
    expect(quantile([], 0.5)).toBeNaN()
    const q = quantiles([5, 1, 3])
    expect(q).toMatchObject({ min: 1, median: 3, max: 5, q1: 2, q3: 4, mean: 3 })
  })
})

describe('logBins', () => {
  it('builds 1/2/5 bins that cover every value', () => {
    const bins = logBins([40, 120, 900, 1800, 14_500])
    expect(bins[0]!.x0).toBeLessThanOrEqual(40)
    expect(bins[bins.length - 1]!.x1).toBeGreaterThan(14_500)
    expect(bins.reduce((a, b) => a + b.count, 0)).toBe(5)
    for (const b of bins)
      expect([1, 2, 5]).toContain(Number((b.x0 / 10 ** Math.floor(Math.log10(b.x0))).toFixed(6)))
    expect(bins.find((b) => b.x0 === 1000)!.count).toBe(1)
  })
  it('handles empty input', () => {
    expect(logBins([])).toEqual([])
  })
})

describe('computeMetrics', () => {
  it('summarises the multi-agent sample', () => {
    const tl = buildTimeline(sample('sample-multi-agent-orchestrator'))
    const m = computeMetrics(tl)
    expect(m.steps).toBe(42)
    expect(m.agents.map((a) => a.agent)).toEqual([
      'orchestrator',
      'security-reviewer',
      'docs-auditor',
      'load-tester',
    ])
    expect(m.agents.reduce((a, b) => a + b.steps, 0)).toBe(42)
    expect(m.cost.total).toBeCloseTo(tl.cumulative.at(-1)!.cost.total, 10)
    expect(m.cacheHitRate).toBeGreaterThan(0)
    expect(m.cacheHitRate).toBeLessThan(1)
    expect(m.cacheSaved).toBeCloseTo(m.uncachedCost - m.cost.total, 10)
    // Parallel tools: summed time exceeds the time any tool was running.
    expect(m.toolTimeMs).toBeGreaterThan(m.toolBusyMs)
    expect(m.toolBusyMs).toBeLessThanOrEqual(m.wallMs)
    expect(m.errorRate).toBe(0)
    expect(m.tools.find((t) => t.name === 'bash')!.calls).toBe(4)
    // Zero-duration hand-offs are not latencies.
    expect(m.tools.find((t) => t.name === 'spawn_subagent')!.latencies).toEqual([])
  })

  it('counts failures in the failing sample', () => {
    const m = computeMetrics(buildTimeline(sample('sample-failing-run-recovery')))
    expect(m.failedToolResults).toBe(4)
    expect(m.errorSteps).toBe(1)
    expect(m.errorRate).toBeCloseTo(5 / (m.toolResults + 1))
  })
})

describe('series', () => {
  const tl = buildTimeline(sample('sample-research-vector-dbs'))
  const pts = cumulativeSeries(tl, (c) => c.cost.total)
  it('starts at 0, is monotone and ends at the run end', () => {
    expect(pts[0]).toEqual({ t: 0, v: 0 })
    expect(pts.at(-1)!.t).toBe(tl.durationMs)
    for (let i = 1; i < pts.length; i++) {
      expect(pts[i]!.t).toBeGreaterThan(pts[i - 1]!.t)
      expect(pts[i]!.v).toBeGreaterThanOrEqual(pts[i - 1]!.v)
    }
    expect(pts.at(-1)!.v).toBeCloseTo(tl.cumulative.at(-1)!.cost.total)
  })
  it('reads step-after values', () => {
    const s = [
      { t: 0, v: 0 },
      { t: 10, v: 5 },
      { t: 20, v: 7 },
    ]
    expect(valueAt(s, -1)).toBe(0)
    expect(valueAt(s, 9)).toBe(0)
    expect(valueAt(s, 10)).toBe(5)
    expect(valueAt(s, 99)).toBe(7)
  })
  it('ranks top steps', () => {
    const slow = topSteps(tl, 'duration', 3)
    expect(slow).toHaveLength(3)
    expect(slow[0]!.value).toBeGreaterThanOrEqual(slow[1]!.value)
    const costly = topSteps(tl, 'cost', 100)
    expect(costly.every((r) => r.value > 0)).toBe(true)
  })
})

describe('scales', () => {
  it('makes nice ticks', () => {
    expect(niceTicks(0.075, 4)).toEqual([0, 0.02, 0.04, 0.06, 0.08])
    expect(niceTicks(9, 3)).toEqual([0, 5, 10])
    expect(niceTicks(0)).toEqual([0, 1])
    expect(formatMsShort(40)).toBe('40ms')
    expect(formatMsShort(2500)).toBe('2.5s')
    expect(formatMsShort(100_000)).toBe('100s')
    expect(formatMsShort(150_000)).toBe('2.5m')
  })
})

describe('insights', () => {
  it('detects retries after failed tool calls and rate limits', () => {
    const r = detectRetries(sample('sample-failing-run-recovery').steps)
    expect(r.retries).toBeGreaterThanOrEqual(3)
    expect(r.byTool.get('stripe_list_payouts')).toBe(2)
    expect(r.rateLimits).toHaveLength(1)
    expect(r.retriesAfterRateLimit).toBe(1)
  })

  it('pluralises retries', () => {
    const tl = buildTimeline(sample('sample-failing-run-recovery'))
    const ins = computeInsights(tl, computeMetrics(tl))
    expect(ins.find((i) => i.id === 'retries')!.title).toBe('4 retries after failed tool calls')
  })

  it('explains the failing run', () => {
    const tl = buildTimeline(sample('sample-failing-run-recovery'))
    const ins = computeInsights(tl, computeMetrics(tl))
    const ids = ins.map((i) => i.id)
    expect(ids).toEqual(expect.arrayContaining(['rate-limit', 'retries', 'errors', 'cache']))
    expect(ins[0]!.id).toBe('rate-limit')
    expect(ins.find((i) => i.id === 'cache')!.title).toMatch(
      /^Prompt caching saved \$[\d.]+ \(\d+%\)$/,
    )
    for (let i = 1; i < ins.length; i++)
      expect(ins[i - 1]!.weight).toBeGreaterThanOrEqual(ins[i]!.weight)
  })

  it('reports wall-time share, parallelism and cheap models for the multi-agent run', () => {
    const tl = buildTimeline(sample('sample-multi-agent-orchestrator'))
    const ins = computeInsights(tl, computeMetrics(tl))
    expect(ins.find((i) => i.id === 'top-tool')!.title).toMatch(
      /^bash accounts for \d+% of wall time$/,
    )
    expect(ins.some((i) => i.id === 'parallel')).toBe(true)
    expect(ins.some((i) => i.id === 'cheap-model')).toBe(true)
    expect(ins.some((i) => i.id === 'no-errors')).toBe(true)
  })

  it('flags a low cache hit rate', () => {
    const b = new TraceBuilder('a', 'claude-opus-5-5')
    b.user('hi')
    b.say('hello', 100, {
      usage: { inputTokens: 5000, outputTokens: 100, cacheReadTokens: 0, cacheWriteTokens: 0 },
    })
    const tl = buildTimeline(
      b.build({
        id: 't',
        title: 't',
        description: '',
        createdAt: '2026-01-01T00:00:00Z',
        tags: [],
      }),
    )
    const ins = computeInsights(tl, computeMetrics(tl))
    expect(ins.some((i) => i.id === 'cache-low')).toBe(true)
    expect(ins.some((i) => i.id === 'cost-output')).toBe(true)
  })
})
