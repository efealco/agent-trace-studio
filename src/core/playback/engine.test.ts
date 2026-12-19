import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SCHEMA_VERSION, type Trace } from '@/core/trace/schema'
import { parseTrace } from '@/core/trace/validate'
import { PlaybackEngine, clampSpeed, browserScheduler, type Scheduler } from './engine'
import {
  activeStepsAt,
  buildTimeline,
  cursorAt,
  finalTotals,
  totalsAt,
  visibleStepsAt,
} from './timeline'
import { createPlaybackStore } from './store'

const trace: Trace = parseTrace({
  schemaVersion: SCHEMA_VERSION,
  id: 'pb',
  title: 'Playback',
  model: 'claude-opus-5-5',
  createdAt: '2026-12-01T00:00:00Z',
  steps: [
    { id: 'c', kind: 'tool_call', startMs: 2000, durationMs: 500, tool: { name: 'x' } },
    { id: 'a', kind: 'user', startMs: 0, content: 'go' },
    {
      id: 'b',
      kind: 'assistant',
      startMs: 1000,
      durationMs: 1000,
      usage: { inputTokens: 1_000_000, outputTokens: 0 },
    },
    {
      id: 'd',
      kind: 'tool_result',
      startMs: 2500,
      durationMs: 0,
      tool: { name: 'x', isError: true },
    },
    { id: 'e', kind: 'error', startMs: 2500, durationMs: 1500, content: 'boom' },
  ],
})

/** Manual scheduler: frames run only when `flush` is called. */
function manualScheduler() {
  let now = 0
  let queue: (() => void)[] = []
  const s: Scheduler & { flush: (ms: number) => void; pending: () => number } = {
    now: () => now,
    request: (cb) => {
      queue.push(cb)
      return cb
    },
    cancel: (h) => {
      queue = queue.filter((cb) => cb !== h)
    },
    flush: (ms) => {
      now += ms
      const q = queue
      queue = []
      q.forEach((cb) => cb())
    },
    pending: () => queue.length,
  }
  return s
}

describe('timeline', () => {
  const tl = buildTimeline(trace)

  it('sorts steps and computes duration', () => {
    expect(tl.steps.map((s) => s.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(tl.durationMs).toBe(4000)
    expect(tl.indexById.get('c')).toBe(2)
  })

  it('finds the cursor by time', () => {
    expect(cursorAt(tl, -1)).toBe(-1)
    expect(cursorAt(tl, 0)).toBe(0)
    expect(cursorAt(tl, 999)).toBe(0)
    expect(cursorAt(tl, 2500)).toBe(4)
    expect(cursorAt(tl, 1e9)).toBe(4)
  })

  it('lists visible and active steps', () => {
    expect(visibleStepsAt(tl, 1500).map((s) => s.id)).toEqual(['a', 'b'])
    expect(activeStepsAt(tl, 1500).map((s) => s.id)).toEqual(['b'])
    expect(activeStepsAt(tl, 0).map((s) => s.id)).toEqual(['a'])
    expect(activeStepsAt(tl, 2500).map((s) => s.id)).toEqual(['d', 'e'])
  })

  it('derives running totals', () => {
    expect(totalsAt(tl, -5).steps).toBe(0)
    const mid = totalsAt(tl, 1000)
    expect(mid.tokens).toBe(1_000_000)
    expect(mid.cost.total).toBeCloseTo(4)
    const end = finalTotals(tl)
    expect(end).toMatchObject({ steps: 5, toolCalls: 1, errors: 2 })
    expect(finalTotals(buildTimeline({ ...trace, steps: [] })).steps).toBe(0)
  })
})

describe('PlaybackEngine', () => {
  let sched: ReturnType<typeof manualScheduler>
  let engine: PlaybackEngine

  beforeEach(() => {
    sched = manualScheduler()
    engine = new PlaybackEngine(sched)
    engine.load(trace)
  })

  it('starts paused at 0', () => {
    expect(engine.getSnapshot()).toMatchObject({
      timeMs: 0,
      playing: false,
      cursor: 0,
      durationMs: 4000,
      ended: false,
    })
  })

  it('plays on the scheduler and stops at the end', () => {
    engine.play()
    expect(engine.getSnapshot().playing).toBe(true)
    sched.flush(500)
    expect(engine.getSnapshot().timeMs).toBe(250) // first frame clamps nothing: 500ms > 250 cap
    sched.flush(100)
    expect(engine.getSnapshot().timeMs).toBe(350)
    for (let i = 0; i < 40; i++) sched.flush(100)
    expect(engine.getSnapshot()).toMatchObject({ timeMs: 4000, playing: false, ended: true })
    expect(sched.pending()).toBe(0)
  })

  it('restarts from 0 when playing at the end and ignores double play', () => {
    engine.seek(4000)
    engine.play()
    engine.play()
    expect(engine.getSnapshot().timeMs).toBe(0)
    expect(sched.pending()).toBe(1)
  })

  it('applies speed and clamps it', () => {
    engine.setSpeed(4)
    engine.advance(100)
    expect(engine.getSnapshot().timeMs).toBe(400)
    engine.setSpeed(100)
    expect(engine.getSnapshot().speed).toBe(8)
    expect(clampSpeed(0.1)).toBe(0.5)
    expect(clampSpeed(Number.NaN)).toBe(1)
    engine.advance(0)
    expect(engine.getSnapshot().timeMs).toBe(400)
  })

  it('steps forward and back through start times', () => {
    engine.stepForward()
    expect(engine.getSnapshot().timeMs).toBe(1000)
    engine.stepForward()
    engine.stepForward()
    expect(engine.getSnapshot()).toMatchObject({ timeMs: 2500, cursor: 4 })
    engine.stepForward()
    expect(engine.getSnapshot().timeMs).toBe(4000)
    engine.stepBack()
    expect(engine.getSnapshot().timeMs).toBe(2500)
    engine.seek(1500)
    engine.stepBack()
    expect(engine.getSnapshot().timeMs).toBe(1000)
    engine.stepBack()
    engine.stepBack()
    expect(engine.getSnapshot()).toMatchObject({ timeMs: 0, cursor: 0 })
  })

  it('pauses when stepping during playback', () => {
    engine.play()
    engine.stepForward()
    expect(engine.getSnapshot().playing).toBe(false)
  })

  it('seeks with clamping and by step', () => {
    engine.seek(-10)
    expect(engine.getSnapshot().timeMs).toBe(0)
    engine.seek(99999)
    expect(engine.getSnapshot().timeMs).toBe(4000)
    engine.seek(Number.NaN)
    expect(engine.getSnapshot().timeMs).toBe(0)
    engine.seekToStep('c')
    expect(engine.getSnapshot().timeMs).toBe(2000)
    engine.seekToStep('missing')
    expect(engine.getSnapshot().timeMs).toBe(2000)
    engine.seekToIndex(99)
    expect(engine.getSnapshot().timeMs).toBe(2500)
    engine.seekToIndex(-1)
    expect(engine.getSnapshot().timeMs).toBe(0)
  })

  it('stops playing when seeking to the end', () => {
    engine.play()
    engine.seek(4000)
    expect(engine.getSnapshot().playing).toBe(false)
  })

  it('toggles, resets and notifies subscribers', () => {
    const listener = vi.fn()
    const unsub = engine.subscribe(listener)
    engine.toggle()
    expect(engine.getSnapshot().playing).toBe(true)
    engine.toggle()
    engine.pause()
    expect(engine.getSnapshot().playing).toBe(false)
    engine.seek(3000)
    engine.reset()
    expect(engine.getSnapshot().timeMs).toBe(0)
    expect(listener).toHaveBeenCalled()
    unsub()
    const calls = listener.mock.calls.length
    engine.seek(10)
    expect(listener.mock.calls.length).toBe(calls)
  })

  it('handles null and empty traces safely', () => {
    engine.load(null)
    engine.play()
    engine.stepForward()
    engine.stepBack()
    engine.seekToIndex(1)
    engine.advance(100)
    expect(engine.getSnapshot()).toMatchObject({
      timeline: null,
      playing: false,
      cursor: -1,
      ended: false,
    })
    engine.load({ ...trace, steps: [] })
    engine.play()
    expect(engine.getSnapshot().playing).toBe(false)
  })

  it('loads at end and accepts prebuilt timelines', () => {
    engine.load(buildTimeline(trace), { atEnd: true })
    expect(engine.getSnapshot()).toMatchObject({ timeMs: 4000, ended: true })
    engine.dispose()
  })

  it('works with the browser scheduler', () => {
    vi.useFakeTimers()
    const e = new PlaybackEngine(browserScheduler)
    e.load(trace)
    e.play()
    vi.advanceTimersByTime(100)
    expect(e.getSnapshot().timeMs).toBeGreaterThan(0)
    e.dispose()
    vi.useRealTimers()
  })
})

describe('playback store', () => {
  it('wraps the engine and follows the cursor', () => {
    const sched = manualScheduler()
    const store = createPlaybackStore(sched)
    const s = () => store.getState()
    s().loadTrace(trace)
    expect(s().trace?.id).toBe('pb')
    expect(s().selectedStepId).toBe('a')
    s().stepForward()
    expect(s().selectedStepId).toBe('b')
    s().selectStep('d')
    expect(s()).toMatchObject({ selectedStepId: 'd', followCursor: false, timeMs: 2500 })
    s().stepBack()
    expect(s()).toMatchObject({ followCursor: true, selectedStepId: 'c' })
    s().selectStep('a', { seek: false })
    expect(s().timeMs).toBe(2000)
    s().setFollowCursor(true)
    expect(s().selectedStepId).toBe('c')
    s().setFollowCursor(false)
    s().selectStep(null)
    expect(s().selectedStepId).toBeNull()
    s().hoverStep('b')
    expect(s().hoveredStepId).toBe('b')
    s().setSpeed(2)
    expect(s().speed).toBe(2)
    s().seek(1000)
    s().seekToStep('c')
    expect(s().timeMs).toBe(2000)
    s().play()
    expect(s().playing).toBe(true)
    s().pause()
    s().toggle()
    expect(s().playing).toBe(true)
    s().toggle()
    s().reset()
    expect(s().timeMs).toBe(0)
    s().loadTrace(null)
    expect(s().selectedStepId).toBeNull()
  })
})
