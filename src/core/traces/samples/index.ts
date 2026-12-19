import type { Trace } from '@/core/trace/schema'
import { researchVectorDbs } from './research-vector-dbs'
import { codingFixTest } from './coding-fix-test'
import { dataAnalysisCsv } from './data-analysis-csv'
import { multiAgentOrchestrator } from './multi-agent-orchestrator'
import { failingRunRecovery } from './failing-run-recovery'

/**
 * Bundled, ILLUSTRATIVE sample traces. They are hand-authored to be realistic
 * (token counts, cache reads, latencies) but are not real recordings.
 */
export const SAMPLE_FACTORIES = [
  researchVectorDbs,
  codingFixTest,
  dataAnalysisCsv,
  multiAgentOrchestrator,
  failingRunRecovery,
] as const

let cache: Trace[] | null = null

export function getSampleTraces(): Trace[] {
  cache ??= SAMPLE_FACTORIES.map((make) => make())
  return cache
}

export function isSampleTrace(trace: Pick<Trace, 'meta'>): boolean {
  return trace.meta.sample === true
}
