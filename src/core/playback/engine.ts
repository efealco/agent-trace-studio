import type { Trace } from '@/core/trace/schema'
import {
  buildTimeline,
  cursorAt,
  EMPTY_TOTALS,
  totalsAt,
  type RunningTotals,
  type Timeline,
} from './timeline'

export const PLAYBACK_SPEEDS = [0.5, 1, 2, 4, 8] as const
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number]
export const MIN_SPEED = 0.5
export const MAX_SPEED = 8

/** Injected clock, so the engine runs on rAF in the browser and manually in tests. */
export interface Scheduler {
  now(): number
  request(cb: () => void): unknown
  cancel(handle: unknown): void
}

export const browserScheduler: Scheduler = {
  now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  request: (cb) =>
    typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(cb) : setTimeout(cb, 16),
  cancel: (h) =>
    typeof cancelAnimationFrame !== 'undefined'
      ? cancelAnimationFrame(h as number)
      : clearTimeout(h as ReturnType<typeof setTimeout>),
}

export interface PlaybackSnapshot {
  timeline: Timeline | null
  timeMs: number
  durationMs: number
  playing: boolean
  speed: number
  /** Index (into `timeline.steps`) of the most recently started step, -1 before the first. */
  cursor: number
  /** Running totals for everything started at `timeMs`. */
  totals: RunningTotals
  /** True when `timeMs` has reached the end of the trace. */
  ended: boolean
}

/** Next/previous preset speed relative to `current` (clamped to the preset range). */
export function nextSpeed(current: number, dir: 1 | -1): number {
  const speeds = PLAYBACK_SPEEDS as readonly number[]
  const i = speeds.findIndex((s) => s >= current)
  const idx = i === -1 ? speeds.length - 1 : i
  return speeds[Math.min(speeds.length - 1, Math.max(0, idx + dir))]!
}

type Listener = (snapshot: PlaybackSnapshot) => void

export const clampSpeed = (speed: number) =>
  Math.min(MAX_SPEED, Math.max(MIN_SPEED, Number.isFinite(speed) ? speed : 1))

/**
 * Framework-agnostic playback engine.
 *
 * Owns a virtual clock (`timeMs`) over a timeline. `advance(dt)` moves the
 * clock by `dt * speed`; while playing, the scheduler calls it every frame.
 * Subscribers receive immutable snapshots (safe for React/Zustand).
 */
export class PlaybackEngine {
  private timeline: Timeline | null = null
  private timeMs = 0
  private playing = false
  private speed = 1
  private listeners = new Set<Listener>()
  private frame: unknown = null
  private lastTick = 0
  private snapshot: PlaybackSnapshot

  constructor(private readonly scheduler: Scheduler = browserScheduler) {
    this.snapshot = this.compute()
  }

  /* ----------------------------------------------------------- lifecycle */

  load(trace: Trace | Timeline | null, options: { atEnd?: boolean } = {}): void {
    this.stopLoop()
    this.playing = false
    this.timeline = trace === null ? null : 'starts' in trace ? trace : buildTimeline(trace)
    this.timeMs = options.atEnd && this.timeline ? this.timeline.durationMs : 0
    this.emit()
  }

  dispose(): void {
    this.stopLoop()
    this.listeners.clear()
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getSnapshot = (): PlaybackSnapshot => this.snapshot

  /* ------------------------------------------------------------ controls */

  play(): void {
    if (!this.timeline || this.timeline.steps.length === 0 || this.playing) return
    if (this.timeMs >= this.timeline.durationMs) this.timeMs = 0
    this.playing = true
    this.startLoop()
    this.emit()
  }

  pause(): void {
    if (!this.playing) return
    this.playing = false
    this.stopLoop()
    this.emit()
  }

  toggle(): void {
    if (this.playing) this.pause()
    else this.play()
  }

  setSpeed(speed: number): void {
    this.speed = clampSpeed(speed)
    this.emit()
  }

  seek(timeMs: number): void {
    const max = this.timeline?.durationMs ?? 0
    this.timeMs = Math.min(max, Math.max(0, Number.isFinite(timeMs) ? timeMs : 0))
    if (this.playing && this.timeMs >= max) {
      this.playing = false
      this.stopLoop()
    }
    this.emit()
  }

  /** Jump to the start of step `index` (clamped). -1 rewinds to 0. */
  seekToIndex(index: number): void {
    if (!this.timeline || this.timeline.steps.length === 0) return
    if (index < 0) return this.seek(0)
    const i = Math.min(index, this.timeline.steps.length - 1)
    this.seek(this.timeline.starts[i]!)
  }

  seekToStep(id: string): void {
    const i = this.timeline?.indexById.get(id)
    if (i !== undefined) this.seekToIndex(i)
  }

  /** Move to the next step start. Steps sharing a start time are visited together. */
  stepForward(): void {
    if (!this.timeline) return
    const { starts } = this.timeline
    const next = starts.findIndex((s) => s > this.timeMs)
    this.pause()
    if (next === -1) this.seek(this.timeline.durationMs)
    else this.seek(starts[next]!)
  }

  /** Move to the previous step start (or 0). */
  stepBack(): void {
    if (!this.timeline) return
    this.pause()
    const { starts } = this.timeline
    let target = 0
    for (let i = starts.length - 1; i >= 0; i--) {
      if (starts[i]! < this.timeMs) {
        target = starts[i]!
        break
      }
    }
    this.seek(target)
  }

  reset(): void {
    this.pause()
    this.seek(0)
  }

  /** Advance the virtual clock by real `deltaMs` (scaled by speed). */
  advance(deltaMs: number): void {
    if (!this.timeline || deltaMs <= 0) return
    const next = this.timeMs + deltaMs * this.speed
    if (next >= this.timeline.durationMs) {
      this.timeMs = this.timeline.durationMs
      this.playing = false
      this.stopLoop()
    } else {
      this.timeMs = next
    }
    this.emit()
  }

  /* ------------------------------------------------------------ internals */

  private startLoop(): void {
    this.stopLoop()
    this.lastTick = this.scheduler.now()
    const tick = () => {
      const now = this.scheduler.now()
      // Clamp huge deltas (background tabs) to keep playback smooth.
      const delta = Math.min(250, now - this.lastTick)
      this.lastTick = now
      this.advance(delta)
      if (this.playing) this.frame = this.scheduler.request(tick)
    }
    this.frame = this.scheduler.request(tick)
  }

  private stopLoop(): void {
    if (this.frame !== null) this.scheduler.cancel(this.frame)
    this.frame = null
  }

  private compute(): PlaybackSnapshot {
    const tl = this.timeline
    const durationMs = tl?.durationMs ?? 0
    return {
      timeline: tl,
      timeMs: this.timeMs,
      durationMs,
      playing: this.playing,
      speed: this.speed,
      cursor: tl ? cursorAt(tl, this.timeMs) : -1,
      totals: tl ? totalsAt(tl, this.timeMs) : EMPTY_TOTALS,
      ended: tl !== null && tl.steps.length > 0 && this.timeMs >= durationMs,
    }
  }

  private emit(): void {
    this.snapshot = this.compute()
    for (const l of this.listeners) l(this.snapshot)
  }
}
