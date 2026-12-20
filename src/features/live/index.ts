import { lazy } from 'react'
import { Radio } from 'lucide-react'
import { defineView } from '@/app/types'

/** Live run view. Owned by the `features/live` workstream; see docs/ARCHITECTURE.md. */
export const liveView = defineView({
  id: 'live',
  label: 'Live run',
  icon: Radio,
  description:
    'Run a Claude agent in your browser (simulated demo or your own API key) and watch the trace stream in',
  component: lazy(() => import('./LiveView')),
})

/** Opens `#t=` share links. Shell integration: `useSharedTraceImport((t) => setTrace(t.id))`. */
export { useSharedTraceImport } from './share/useSharedTraceImport'
