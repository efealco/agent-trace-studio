import { ChartNoAxesCombined } from 'lucide-react'
import { EmptyState } from '@/design'

/** Placeholder. Replace with the real Analytics implementation. */
export default function AnalyticsView() {
  return (
    <EmptyState
      icon={<ChartNoAxesCombined />}
      eyebrow="Coming soon"
      title="Analytics"
      description="Token, cost and latency breakdowns: where the money and the time went, and how much prompt caching saved."
    >
      <ul className="mt-5 flex flex-col items-start gap-1.5 text-left text-[13px] text-muted">
        <li key={'Cost by model & tool'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Cost by model & tool
        </li>
        <li key={'Cache hit savings'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Cache hit savings
        </li>
        <li key={'Latency distribution'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Latency distribution
        </li>
      </ul>
    </EmptyState>
  )
}
