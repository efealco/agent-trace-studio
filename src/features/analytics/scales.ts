/** Small scale helpers for the hand-made SVG charts. */

/** "Nice" ticks from 0 to >= max, about `count` intervals (1/2/2.5/5 x 10^k steps). */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0) || !Number.isFinite(max)) return [0, 1]
  const raw = max / count
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * pow).find((s) => s >= raw) ?? 10 * pow
  const ticks: number[] = []
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Number(v.toPrecision(12)))
  if (ticks.length < 2) ticks.push(step)
  return ticks
}

export function linear(d0: number, d1: number, r0: number, r1: number) {
  const k = (r1 - r0) / (d1 - d0 || 1)
  return (v: number) => r0 + (v - d0) * k
}

export function log(d0: number, d1: number, r0: number, r1: number) {
  const l0 = Math.log10(Math.max(d0, 1e-9))
  const l1 = Math.log10(Math.max(d1, 1e-9))
  const k = (r1 - r0) / (l1 - l0 || 1)
  return (v: number) => r0 + (Math.log10(Math.max(v, 1e-9)) - l0) * k
}

/** Compact latency label for axis ticks: 50ms, 1s, 2.5s, 1m. */
export function formatMsShort(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 120_000) return `${Number((ms / 1000).toFixed(1))}s`
  return `${Number((ms / 60_000).toFixed(1))}m`
}
