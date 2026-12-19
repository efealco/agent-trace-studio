import { lazy } from 'react'
import { Network } from 'lucide-react'
import { defineView } from '@/app/types'

/** Agent graph view. Owned by the `features/graph` workstream; see docs/ARCHITECTURE.md. */
export const graphView = defineView({
  id: 'graph',
  label: 'Graph',
  icon: Network,
  description: 'See the run as a live node graph',
  badge: 'Soon',
  component: lazy(() => import('./GraphView')),
})
