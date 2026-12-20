import type { ViewWindow } from './ticks'

/** Linear time scale for the visible window. */
export interface TimeScale {
  x: (ms: number) => number
  ms: (x: number) => number
  width: number
  window: ViewWindow
}

export function makeScale(window: ViewWindow, width: number): TimeScale {
  const span = window.end - window.start || 1
  const k = width / span
  return {
    x: (ms) => (ms - window.start) * k,
    ms: (x) => window.start + x / k,
    width,
    window,
  }
}
