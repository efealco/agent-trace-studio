import { createContext, useContext } from 'react'
import type { GraphLayout } from './layout'

export interface GraphContextValue {
  layout: GraphLayout
  reduceMotion: boolean
  /** Canvas width in px (for labels pinned to the visible area). */
  canvasWidth: number
}

export const GraphContext = createContext<GraphContextValue | null>(null)

export function useGraphContext(): GraphContextValue {
  const ctx = useContext(GraphContext)
  if (!ctx) throw new Error('Graph nodes must render inside <GraphContext>')
  return ctx
}
