import { lazy } from 'react'
import { ListTree } from 'lucide-react'
import { defineView } from '@/app/types'

/** Default view: chronological step list synced with playback. */
export const listView = defineView({
  id: 'list',
  label: 'Steps',
  icon: ListTree,
  description: 'Chronological list of every step, synced with playback',
  component: lazy(() => import('./ListView')),
})
