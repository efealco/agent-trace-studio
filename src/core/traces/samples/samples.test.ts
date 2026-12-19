import { describe, expect, it } from 'vitest'
import { getSampleTraces, isSampleTrace } from '.'
import { traceSchema } from '@/core/trace/schema'
import { buildTimeline, finalTotals } from '@/core/playback/timeline'

describe('sample traces', () => {
  const samples = getSampleTraces()

  it('has five valid, uniquely identified samples', () => {
    expect(samples).toHaveLength(5)
    expect(new Set(samples.map((s) => s.id)).size).toBe(5)
    for (const s of samples) expect(traceSchema.safeParse(s).success).toBe(true)
  })

  it.each(getSampleTraces().map((s) => [s.id, s] as const))(
    '%s is rich and labeled as a sample',
    (_id, trace) => {
      expect(trace.steps.length).toBeGreaterThanOrEqual(20)
      expect(trace.steps.length).toBeLessThanOrEqual(60)
      expect(isSampleTrace(trace)).toBe(true)
      const totals = finalTotals(buildTimeline(trace))
      expect(totals.cost.total).toBeGreaterThan(0)
      expect(totals.usage.cacheReadTokens).toBeGreaterThan(0)
    },
  )

  it('multi-agent sample has overlapping subagents nested under the orchestrator', () => {
    const t = samples.find((s) => s.id === 'sample-multi-agent-orchestrator')!
    const starts = t.steps.filter((s) => s.kind === 'subagent_start')
    expect(starts).toHaveLength(3)
    const ranges = starts.map((start) => {
      const end = t.steps.find((s) => s.kind === 'subagent_end' && s.agent === start.agent)!
      return [start.startMs, end.startMs] as const
    })
    expect(ranges[0]![0] < ranges[1]![1] && ranges[1]![0] < ranges[0]![1]).toBe(true)
    expect(t.steps.some((s) => s.parentId === starts[0]!.id)).toBe(true)
    expect(new Set(t.steps.map((s) => s.model).filter(Boolean))).toContain('claude-haiku-5-5')
  })

  it('failing sample contains tool errors and an API error', () => {
    const t = samples.find((s) => s.id === 'sample-failing-run-recovery')!
    expect(t.steps.some((s) => s.kind === 'error')).toBe(true)
    expect(t.steps.filter((s) => s.tool?.isError).length).toBeGreaterThanOrEqual(3)
  })
})
