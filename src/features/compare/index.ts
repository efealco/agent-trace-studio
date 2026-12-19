import { lazy } from 'react'
import { GitCompareArrows } from 'lucide-react'
import { defineView } from '@/app/types'

/** Compare runs view. Owned by the `features/compare` workstream; see docs/ARCHITECTURE.md. */
export const compareView = defineView({
  id: 'compare',
  label: 'Compare',
  icon: GitCompareArrows,
  description: 'Diff two runs side by side',
  badge: 'Soon',
  component: lazy(() => import('./CompareView')),
})
