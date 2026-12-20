import type { Trace } from '@/core/trace/schema'

/** Pairs that make an instructive comparison by default. */
const PREFERRED: Record<string, string> = {
  'sample-failing-run-recovery': 'sample-research-vector-dbs',
  'sample-research-vector-dbs': 'sample-failing-run-recovery',
  'sample-multi-agent-orchestrator': 'sample-research-vector-dbs',
  'sample-coding-fix-test': 'sample-failing-run-recovery',
  'sample-data-analysis-csv': 'sample-research-vector-dbs',
}

/** Default second trace: a preferred partner, else the first other trace. */
export function defaultCompareId(aId: string, traces: readonly Pick<Trace, 'id'>[]): string | null {
  const preferred = PREFERRED[aId]
  if (preferred && traces.some((t) => t.id === preferred)) return preferred
  return traces.find((t) => t.id !== aId)?.id ?? null
}
