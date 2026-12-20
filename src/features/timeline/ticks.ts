/** Time-axis helpers: adaptive "nice" tick steps and labels. */

const NICE = [1, 2, 5]

/** Smallest nice step (1/2/5 x 10^k ms) that keeps ticks at least `minPx` apart. */
export function niceTickStep(spanMs: number, widthPx: number, minPx = 90): number {
  if (spanMs <= 0 || widthPx <= 0) return 1000
  const raw = (spanMs / widthPx) * minPx
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-6)))
  for (const n of NICE) if (n * pow >= raw) return Math.max(1, n * pow)
  return Math.max(1, 10 * pow)
}

/** Tick positions (multiples of `step`) inside [start, end]. */
export function ticksBetween(startMs: number, endMs: number, step: number): number[] {
  const out: number[] = []
  const first = Math.ceil(startMs / step) * step
  for (let t = first; t <= endMs + 1e-9 && out.length < 1000; t += step)
    out.push(Math.round(t * 1000) / 1000)
  return out
}

/** Label for a tick; precision follows the step (e.g. 250ms steps -> "1.25s"). */
export function formatTick(ms: number, step: number): string {
  if (ms === 0) return '0s'
  if (step < 1000) {
    if (ms < 1000) return `${Math.round(ms)}ms`
    const decimals = step < 10 ? 3 : step < 100 ? 2 : 1
    return `${(ms / 1000).toFixed(decimals).replace(/\.?0+$/, '')}s`
  }
  const totalS = ms / 1000
  if (totalS < 60) return `${Math.round(totalS)}s`
  const m = Math.floor(totalS / 60)
  const s = Math.round(totalS % 60)
  return s === 0 ? `${m}m` : `${m}:${String(s).padStart(2, '0')}`
}

export interface ViewWindow {
  start: number
  end: number
}

/** Keep a window inside [0, max] (with a small margin) and at least `minSpan` wide. */
export function clampWindow(w: ViewWindow, max: number, minSpan = 20): ViewWindow {
  const margin = max * 0.02
  const lo = -margin
  const hi = max + margin
  let span = Math.max(minSpan, Math.min(w.end - w.start, hi - lo))
  if (!Number.isFinite(span)) span = hi - lo
  let start = w.start
  if (start < lo) start = lo
  if (start + span > hi) start = hi - span
  return { start, end: start + span }
}

/** Zoom by `factor` (>1 zooms in) keeping `anchorMs` under the pointer. */
export function zoomWindow(w: ViewWindow, factor: number, anchorMs: number): ViewWindow {
  const span = (w.end - w.start) / factor
  const ratio = (anchorMs - w.start) / (w.end - w.start || 1)
  const start = anchorMs - ratio * span
  return { start, end: start + span }
}
