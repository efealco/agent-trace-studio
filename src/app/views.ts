import type { ViewDefinition } from './types'
import { listView } from '@/features/list'
import { graphView } from '@/features/graph'
import { timelineView } from '@/features/timeline'
import { analyticsView } from '@/features/analytics'
import { compareView } from '@/features/compare'
import { liveView } from '@/features/live'

/**
 * View registry. Order here = tab order. Shortcuts are assigned by position
 * (1..9) unless a view sets its own. To add a view: create a feature folder
 * exporting a `ViewDefinition` and append it here (see docs/ARCHITECTURE.md).
 */
export const VIEWS: readonly ViewDefinition[] = [
  listView,
  graphView,
  timelineView,
  analyticsView,
  compareView,
  liveView,
].map((view, i) => ({ ...view, shortcut: view.shortcut ?? String(i + 1) }))

export const DEFAULT_VIEW_ID = 'list'

export function getView(id: string | null | undefined): ViewDefinition {
  return VIEWS.find((v) => v.id === id) ?? VIEWS.find((v) => v.id === DEFAULT_VIEW_ID)!
}
