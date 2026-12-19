import { GitCompareArrows } from 'lucide-react'
import { EmptyState } from '@/design'

/** Placeholder. Replace with the real Compare runs implementation. */
export default function CompareView() {
  return (
    <EmptyState
      icon={<GitCompareArrows />}
      eyebrow="Coming soon"
      title="Compare runs"
      description="Diff two runs side by side: steps, tool usage, tokens and cost, to see exactly what changed between prompts or models."
    >
      <ul className="mt-5 flex flex-col items-start gap-1.5 text-left text-[13px] text-muted">
        <li key={'Step alignment'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Step alignment
        </li>
        <li key={'Cost & latency deltas'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Cost & latency deltas
        </li>
        <li key={'Tool usage diff'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Tool usage diff
        </li>
      </ul>
    </EmptyState>
  )
}
