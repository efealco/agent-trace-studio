import { Network } from 'lucide-react'
import { EmptyState } from '@/design'

/** Placeholder. Replace with the real Agent graph implementation. */
export default function GraphView() {
  return (
    <EmptyState
      icon={<Network />}
      eyebrow="Coming soon"
      title="Agent graph"
      description="See the run as a live node graph: agents, tool calls and results connected by causality, animating as playback advances."
    >
      <ul className="mt-5 flex flex-col items-start gap-1.5 text-left text-[13px] text-muted">
        <li key={'Agent → tool → result edges'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Agent → tool → result edges
        </li>
        <li key={'Subagent clusters'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Subagent clusters
        </li>
        <li key={'Live highlighting synced to playback'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Live highlighting synced to playback
        </li>
      </ul>
    </EmptyState>
  )
}
