/** Maximum number of intervals open at the same time (sweep line). */
export function peakConcurrency(spans: readonly { startMs: number; endMs: number }[]): number {
  const events: [number, number][] = []
  for (const s of spans) {
    if (s.endMs <= s.startMs) continue
    events.push([s.startMs, 1], [s.endMs, -1])
  }
  // Ends sort before starts at the same instant: back-to-back spans don't overlap.
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  let cur = 0
  let peak = spans.length > 0 ? 1 : 0
  for (const [, d] of events) {
    cur += d
    peak = Math.max(peak, cur)
  }
  return peak
}

/** Agents along a path, consecutive duplicates removed: orchestrator → load-tester → orchestrator. */
export function agentSequence(agents: readonly string[]): string[] {
  const out: string[] = []
  for (const a of agents) if (out[out.length - 1] !== a) out.push(a)
  return out
}
