import { memo } from 'react'
import type { Edge, EdgeProps } from '@xyflow/react'
import { usePlaybackStore } from '@/core/playback/store'
import { useGraphContext } from './context'
import type { EdgeLayout } from './layout'

export interface TraceEdgeData extends Record<string, unknown> {
  layout: EdgeLayout
  /** CSS color for the active state. */
  color: string
  targetStart: number
  targetEnd: number
}
export type TraceFlowEdge = Edge<TraceEdgeData, 'trace'>

/**
 * Edge with three states driven by playback: `future` (faint, dashed), `past`
 * (resting) and `active` (target is the current or an in-flight step): bright, with a
 * flowing dash and a pulse travelling along the path.
 */
export const TraceEdge = memo(function TraceEdge({ data }: EdgeProps<TraceFlowEdge>) {
  const { reduceMotion } = useGraphContext()
  const { layout: e, color, targetStart, targetEnd } = data!
  const state = usePlaybackStore((s) => {
    if (s.cursor < e.targetIndex) return 'future'
    if (s.cursor === e.targetIndex) return 'active'
    if (targetEnd > targetStart && s.timeMs >= targetStart && s.timeMs < targetEnd) return 'active'
    return 'past'
  })
  const hl = usePlaybackStore((s) => {
    const h = s.hoveredStepId ?? s.selectedStepId
    return h === e.source || h === e.target
  })
  const active = state === 'active'
  const dur = Math.min(2.4, Math.max(0.7, e.length / 420))

  return (
    <g
      className="g-edge"
      data-kind={e.kind}
      data-state={state}
      data-hl={hl || undefined}
      data-idle={e.label ? true : undefined}
      style={{ ['--g-c' as string]: color }}
    >
      <path className="g-edge-base" d={e.path} markerEnd={markerFor(e, state, hl)} />
      {active && !reduceMotion && (
        <>
          <path className="g-edge-flow" d={e.path} />
          <circle className="g-edge-pulse" r={4.5}>
            <animateMotion dur={`${dur}s`} repeatCount="indefinite" path={e.path} />
          </circle>
          <circle className="g-edge-pulse-core" r={1.8}>
            <animateMotion dur={`${dur}s`} repeatCount="indefinite" path={e.path} />
          </circle>
        </>
      )}
      {e.label && e.labelX !== undefined && e.labelY !== undefined && (
        <text className="g-edge-label" x={e.labelX} y={e.labelY - 7} textAnchor="middle">
          {e.label}
        </text>
      )}
    </g>
  )
})

function markerFor(e: EdgeLayout, state: string, hl: boolean): string | undefined {
  if (state === 'future') return 'url(#g-arrow-future)'
  if (state === 'active' || hl) return `url(#g-arrow-${e.kind}-active)`
  return `url(#g-arrow-${e.kind})`
}

/** Marker definitions referenced by TraceEdge; render once per canvas. */
export function EdgeMarkers() {
  const base = 'color-mix(in oklch, var(--fg) 30%, transparent)'
  const markers: [string, string][] = [
    ['future', 'color-mix(in oklch, var(--fg) 14%, transparent)'],
    ['flow', base],
    ['flow-active', 'var(--accent)'],
    ['pair', 'color-mix(in oklch, var(--kind-tool_call) 70%, transparent)'],
    ['pair-active', 'var(--kind-tool_result)'],
    ['spawn', 'color-mix(in oklch, var(--kind-subagent) 70%, transparent)'],
    ['spawn-active', 'var(--kind-subagent)'],
    ['join', 'color-mix(in oklch, var(--kind-subagent) 70%, transparent)'],
    ['join-active', 'var(--kind-subagent)'],
  ]
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <defs>
        {markers.map(([id, fill]) => (
          <marker
            key={id}
            id={`g-arrow-${id}`}
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M1,1.5 L8.5,5 L1,8.5 Z" style={{ fill }} />
          </marker>
        ))}
      </defs>
    </svg>
  )
}
