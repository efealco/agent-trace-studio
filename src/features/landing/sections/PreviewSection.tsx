import { useMemo } from 'react'
import { useTraceLibrary } from '@/core/traces/registry'
import { LivePreview } from './LivePreview'

const PREVIEW_TRACE_IDS = [
  'sample-multi-agent-orchestrator',
  'sample-coding-fix-test',
  'sample-failing-run-recovery',
]

/** Lazy entry for the live preview: keeps sample traces and the playback core out of the landing chunk. */
export default function PreviewSection() {
  const samples = useTraceLibrary((s) => s.samples)
  const traces = useMemo(() => {
    const picked = PREVIEW_TRACE_IDS.map((id) => samples.find((t) => t.id === id)).filter(
      (t) => t !== undefined,
    )
    return picked.length ? picked : samples.slice(0, 3)
  }, [samples])
  return <LivePreview traces={traces} />
}
