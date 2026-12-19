import { lazy } from 'react'
import { Radio } from 'lucide-react'
import { defineView } from '@/app/types'

/** Live run view. Owned by the `features/live` workstream; see docs/ARCHITECTURE.md. */
export const liveView = defineView({
  id: 'live',
  label: 'Live run',
  icon: Radio,
  description:
    'Run a real Claude agent in your browser with your own API key and watch the trace stream in',
  badge: 'Soon',
  component: lazy(() => import('./LiveView')),
})
