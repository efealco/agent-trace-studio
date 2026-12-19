import type { ComponentType, LazyExoticComponent } from 'react'
import type { LucideIcon } from 'lucide-react'

/**
 * A studio view (tab in the main area). Each feature folder exports one and
 * registers it in src/app/views.ts. Components receive no props: read state
 * from the stores (usePlaybackStore, useTraceLibrary, useUiStore).
 */
export interface ViewDefinition {
  /** URL-safe id, used in `?view=` and for persistence. */
  id: string
  label: string
  icon: LucideIcon
  /** Prefer `lazy(() => import('./MyView'))` so each feature is its own chunk. */
  component: LazyExoticComponent<ComponentType> | ComponentType
  /** Single-key shortcut, e.g. "1". */
  shortcut?: string
  /** One-liner for the command palette. */
  description?: string
  /** Badge shown on the tab, e.g. "Soon" or "Beta". */
  badge?: string
}

export function defineView(view: ViewDefinition): ViewDefinition {
  return view
}
