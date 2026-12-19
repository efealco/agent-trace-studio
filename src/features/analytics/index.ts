import { lazy } from 'react'
import { ChartNoAxesCombined } from 'lucide-react'
import { defineView } from '@/app/types'

/** Analytics view. Owned by the `features/analytics` workstream; see docs/ARCHITECTURE.md. */
export const analyticsView = defineView({
  id: 'analytics',
  label: 'Analytics',
  icon: ChartNoAxesCombined,
  description: 'Token, cost and latency breakdowns',
  badge: 'Soon',
  component: lazy(() => import('./AnalyticsView')),
})
