import type { Viewport } from '@xyflow/react'
import type { Timeline } from '@/core/playback/timeline'
import { stepTitle, totalTokens } from '@/core/trace/utils'
import { stepKindMeta } from '@/design'
import type { TraceFlowEdge } from './edges'
import type { GraphLayout, NodeLayout } from './layout'
import type { GraphFlowNode } from './nodes'

/** Build React Flow nodes/edges from a layout (memoized per trace by the caller). */
export function toFlow(
  timeline: Timeline,
  layout: GraphLayout,
): { nodes: GraphFlowNode[]; edges: TraceFlowEdge[] } {
  const agentIndex = new Map(layout.lanes.map((l, i) => [l.agent, i]))
  const nodes: GraphFlowNode[] = []
  for (const lane of layout.lanes) {
    nodes.push({
      id: `lane:${lane.agent}`,
      type: 'lane',
      position: { x: 0, y: lane.y },
      width: layout.width,
      height: lane.height,
      data: { lane },
      zIndex: -2,
      selectable: false,
      draggable: false,
      focusable: false,
    })
  }
  for (const region of layout.regions) {
    let tokens = 0
    let cost = 0
    let first = Infinity
    let last = 0
    for (const id of region.stepIds) {
      const n = layout.nodeById.get(id)!
      tokens += n.step.usage ? totalTokens(n.step.usage) : 0
      cost += timeline.stepCosts[n.index]?.total ?? 0
      first = Math.min(first, n.step.startMs)
      last = Math.max(last, n.step.startMs + n.step.durationMs)
    }
    nodes.push({
      id: `region:${region.id}`,
      type: 'region',
      position: { x: region.x, y: region.y },
      width: region.width,
      height: region.height,
      data: {
        region,
        tokens,
        cost,
        durationMs: Math.max(0, last - first),
        model: layout.lanes.find((l) => l.agent === region.agent)?.model,
      },
      zIndex: -1,
      selectable: false,
      draggable: false,
      focusable: false,
    })
  }
  for (const n of layout.nodes) {
    nodes.push({
      id: n.id,
      type: 'step',
      position: { x: n.x, y: n.y },
      width: n.width,
      height: n.height,
      data: {
        layout: n,
        tokens: n.step.usage ? totalTokens(n.step.usage) : 0,
        cost: timeline.stepCosts[n.index]?.total ?? 0,
        agentIndex: agentIndex.get(n.step.agent) ?? 0,
      },
      draggable: false,
      selectable: false,
      ariaLabel: `${stepKindMeta(n.step).label}: ${stepTitle(n.step)}`,
    })
  }
  const edges: TraceFlowEdge[] = layout.edges.map((e) => {
    const target = layout.nodeById.get(e.target)!
    const color =
      e.kind === 'spawn' || e.kind === 'join'
        ? 'var(--kind-subagent)'
        : e.kind === 'pair'
          ? target.step.tool?.isError
            ? 'var(--kind-error)'
            : 'var(--kind-tool_result)'
          : 'var(--accent)'
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: 'trace',
      selectable: false,
      focusable: false,
      interactionWidth: 0,
      data: {
        layout: e,
        color,
        targetStart: target.step.startMs,
        targetEnd: target.step.startMs + target.step.durationMs,
      },
    }
  })
  return { nodes, edges }
}

function nodeCenter(n: NodeLayout) {
  return { x: n.x + n.width / 2, y: n.y + n.height / 2 }
}

/**
 * Viewport that brings `n` comfortably into view while moving as little as possible:
 * horizontally it lands at ~62% of the width (history on the left), vertically it
 * only moves when the node is outside the inner band or the graph doesn't fit.
 */
export function revealViewport(
  n: NodeLayout,
  vp: Viewport,
  size: { width: number; height: number },
  graphHeight: number,
  force = false,
): Viewport | null {
  const z = vp.zoom
  const sx = n.x * z + vp.x
  const sy = n.y * z + vp.y
  const sw = n.width * z
  const sh = n.height * z
  const marginX = size.width * 0.12
  const marginY = Math.min(80, size.height * 0.12)
  const inX = sx >= marginX && sx + sw <= size.width - marginX
  const inY = sy >= marginY && sy + sh <= size.height - marginY
  if (inX && inY && !force) return null
  const c = nodeCenter(n)
  let x = vp.x
  let y = vp.y
  if (!inX || force) x = size.width * 0.62 - c.x * z
  if (!inY || force) {
    const fits = graphHeight * z <= size.height - 24
    y = fits ? (size.height - graphHeight * z) / 2 : size.height / 2 - c.y * z
  }
  return { x, y, zoom: z }
}
