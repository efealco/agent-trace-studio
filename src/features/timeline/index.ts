import { lazy } from 'react'
import { GanttChart } from 'lucide-react'
import { defineView } from '@/app/types'

/** Timeline view. Owned by the `features/timeline` workstream; see docs/ARCHITECTURE.md. */
export const timelineView = defineView({
  id: 'timeline',
  label: 'Timeline',
  icon: GanttChart,
  description:
    'A Gantt-style timeline with one lane per agent, showing parallel work, latency and idle gaps at a glance',
  badge: 'Soon',
  component: lazy(() => import('./TimelineView')),
})
