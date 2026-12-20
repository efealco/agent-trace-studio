import { ReactFlowProvider } from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import './graph.css'
import { Network } from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import { EmptyState } from '@/design'
import { GraphCanvas } from './GraphCanvas'

/** Graph view: the run as swimlanes of agents, animated by playback. */
export default function GraphView() {
  const timeline = usePlaybackStore((s) => s.timeline)
  if (!timeline) {
    return (
      <EmptyState
        icon={<Network />}
        title="No trace loaded"
        description="Pick a trace from the sidebar to get started."
      />
    )
  }
  return (
    <ReactFlowProvider key={timeline.trace.id}>
      <GraphCanvas timeline={timeline} />
    </ReactFlowProvider>
  )
}
