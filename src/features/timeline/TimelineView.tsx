import { GanttChart } from 'lucide-react'
import { EmptyState } from '@/design'

/** Placeholder. Replace with the real Timeline implementation. */
export default function TimelineView() {
  return (
    <EmptyState
      icon={<GanttChart />}
      eyebrow="Coming soon"
      title="Timeline"
      description="A Gantt-style timeline with one lane per agent, showing parallel work, latency and idle gaps at a glance."
    >
      <ul className="mt-5 flex flex-col items-start gap-1.5 text-left text-[13px] text-muted">
        <li key={'Lanes per agent'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Lanes per agent
        </li>
        <li key={'Zoom & pan'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Zoom & pan
        </li>
        <li key={'Critical path'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Critical path
        </li>
      </ul>
    </EmptyState>
  )
}
