/** Number, duration and cost formatters shared by every view. */

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** 1234 -> "1,234"; with compact: 12_400 -> "12.4K". */
export function formatNumber(n: number, opts: { compact?: boolean } = {}): string {
  if (!Number.isFinite(n)) return '–'
  return opts.compact && Math.abs(n) >= 10_000 ? compact.format(n) : integer.format(n)
}

export function formatTokens(n: number, opts: { compact?: boolean } = { compact: true }): string {
  return `${formatNumber(n, opts)} tok`
}

/** USD with precision that adapts to magnitude: $0.0042, $0.164, $12.40. */
export function formatCost(usd: number): string {
  if (!Number.isFinite(usd)) return '–'
  if (usd === 0) return '$0.00'
  const abs = Math.abs(usd)
  const digits = abs < 0.01 ? 4 : abs < 1 ? 3 : 2
  return `${usd < 0 ? '-' : ''}$${abs.toFixed(digits)}`
}

/** Human duration: 850ms, 1.4s, 2m 05s, 1h 02m. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '–'
  if (ms < 1000) return `${Math.round(ms)}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`
  const totalS = Math.round(ms / 1000)
  if (totalS < 3600) {
    const m = Math.floor(totalS / 60)
    return `${m}m ${String(totalS % 60).padStart(2, '0')}s`
  }
  const h = Math.floor(totalS / 3600)
  return `${h}h ${String(Math.floor((totalS % 3600) / 60)).padStart(2, '0')}m`
}

/** Playback clock: 0:07.3, 1:02.0 (tenths shown below 10 minutes). */
export function formatClock(ms: number): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0)
  const m = Math.floor(safe / 60_000)
  const s = (safe % 60_000) / 1000
  return m >= 10
    ? `${m}:${String(Math.floor(s)).padStart(2, '0')}`
    : `${m}:${s.toFixed(1).padStart(4, '0')}`
}

export function formatPercent(ratio: number, digits = 0): string {
  if (!Number.isFinite(ratio)) return '–'
  return `${(ratio * 100).toFixed(digits)}%`
}

export function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}
