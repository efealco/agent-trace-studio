import type { Step } from '@/core/trace/schema'
import { buildLayout, fitLaneHeight, packLanes } from './layout'
import { clampWindow, formatTick, niceTickStep, ticksBetween, zoomWindow } from './ticks'
import { makeScale } from './scale'
import { agentSequence, peakConcurrency } from './stats'

const s = (id: string, agent: string, startMs: number, durationMs: number): Step => ({
  id,
  agent,
  kind: 'assistant',
  startMs,
  durationMs,
})

describe('packLanes', () => {
  it('stacks overlapping steps and reuses free lanes', () => {
    const { laneOf, lanes } = packLanes([
      s('a', 'x', 0, 100),
      s('b', 'x', 50, 100),
      s('c', 'x', 120, 10),
    ])
    expect(lanes).toBe(2)
    expect(laneOf.get('a')).toBe(0)
    expect(laneOf.get('b')).toBe(1)
    expect(laneOf.get('c')).toBe(0)
  })
})

describe('buildLayout', () => {
  const steps = [s('a', 'main', 0, 100), s('b', 'sub', 10, 50), s('c', 'sub', 20, 50)]
  it('creates one row per agent in order of appearance', () => {
    const layout = buildLayout(steps, new Set())
    expect(layout.rows.map((r) => r.agent)).toEqual(['main', 'sub'])
    expect(layout.rows[1]!.lanes).toBe(2)
    expect(layout.rows[1]!.y).toBe(layout.rows[0]!.height)
    expect(layout.height).toBe(layout.rows[0]!.height + layout.rows[1]!.height)
  })
  it('collapses rows to a single strip', () => {
    const layout = buildLayout(steps, new Set(['sub']))
    expect(layout.rows[1]!.collapsed).toBe(true)
    expect(layout.pos.get('b')!.y).toBe(layout.pos.get('c')!.y)
  })
  it('fits lane height to the available space within bounds', () => {
    expect(fitLaneHeight(steps, new Set(), 10)).toBe(22)
    expect(fitLaneHeight(steps, new Set(), 10_000)).toBe(40)
    expect(fitLaneHeight(steps, new Set(), 120)).toBeGreaterThanOrEqual(22)
  })
})

describe('ticks', () => {
  it('picks 1/2/5 steps that keep labels apart', () => {
    expect(niceTickStep(30_000, 900, 90)).toBe(5000)
    expect(niceTickStep(1000, 1000, 90)).toBe(100)
    expect(niceTickStep(0, 100)).toBe(1000)
  })
  it('lists multiples of the step inside the range', () => {
    expect(ticksBetween(150, 1000, 250)).toEqual([250, 500, 750, 1000])
  })
  it('formats tick labels by step precision', () => {
    expect(formatTick(0, 1000)).toBe('0s')
    expect(formatTick(500, 100)).toBe('500ms')
    expect(formatTick(1250, 50)).toBe('1.25s')
    expect(formatTick(1500, 500)).toBe('1.5s')
    expect(formatTick(15_000, 5000)).toBe('15s')
    expect(formatTick(90_000, 30_000)).toBe('1:30')
    expect(formatTick(120_000, 60_000)).toBe('2m')
  })
  it('zooms around an anchor and clamps to the trace', () => {
    const w = zoomWindow({ start: 0, end: 1000 }, 2, 500)
    expect(w).toEqual({ start: 250, end: 750 })
    const c = clampWindow({ start: -500, end: 100 }, 1000)
    expect(c.start).toBeCloseTo(-20)
    expect(clampWindow({ start: 0, end: 1 }, 1000, 20).end).toBeCloseTo(20)
    expect(clampWindow({ start: -Infinity, end: Infinity }, 1000)).toEqual({
      start: -20,
      end: 1020,
    })
  })
  it('maps time to pixels and back', () => {
    const sc = makeScale({ start: 100, end: 1100 }, 500)
    expect(sc.x(600)).toBe(250)
    expect(sc.ms(250)).toBe(600)
  })
})

describe('stats', () => {
  it('computes peak concurrency', () => {
    expect(peakConcurrency([])).toBe(0)
    expect(
      peakConcurrency([
        { startMs: 0, endMs: 10 },
        { startMs: 5, endMs: 15 },
        { startMs: 10, endMs: 20 },
        { startMs: 6, endMs: 7 },
      ]),
    ).toBe(3)
  })
  it('dedupes consecutive agents', () => {
    expect(agentSequence(['a', 'a', 'b', 'b', 'a'])).toEqual(['a', 'b', 'a'])
  })
})
