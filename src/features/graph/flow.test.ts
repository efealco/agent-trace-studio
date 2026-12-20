import { describe, expect, it } from 'vitest'
import { buildTimeline } from '@/core/playback/timeline'
import { getSampleTraces } from '@/core/traces/samples'
import { revealViewport, toFlow } from './flow'
import { layoutTrace } from './layout'
import { shortModel } from './format'

const trace = getSampleTraces().find((t) => t.id === 'sample-multi-agent-orchestrator')!
const timeline = buildTimeline(trace)
const layout = layoutTrace(timeline.steps)

describe('toFlow', () => {
  it('emits lanes and regions behind step nodes, and a trace edge per layout edge', () => {
    const { nodes, edges } = toFlow(timeline, layout)
    const byType = (t: string) => nodes.filter((n) => n.type === t)
    expect(byType('lane')).toHaveLength(layout.lanes.length)
    expect(byType('region')).toHaveLength(layout.regions.length)
    expect(byType('step')).toHaveLength(trace.steps.length)
    expect(byType('lane').every((n) => (n.zIndex ?? 0) < 0)).toBe(true)
    expect(byType('region').every((n) => (n.zIndex ?? 0) < 0)).toBe(true)
    expect(edges).toHaveLength(layout.edges.length)
    expect(edges.every((e) => e.type === 'trace' && e.data!.layout.path.startsWith('M'))).toBe(true)
    const region = byType('region')[0]!
    if (region.type === 'region') {
      expect(region.data.cost).toBeGreaterThan(0)
      expect(region.data.durationMs).toBeGreaterThan(0)
    }
  })
})

describe('revealViewport', () => {
  const node = layout.nodes[10]!
  const size = { width: 800, height: 600 }

  it('does nothing when the node is already comfortably in view', () => {
    const vp = { x: 400 - (node.x + node.width / 2), y: 300 - (node.y + node.height / 2), zoom: 1 }
    expect(revealViewport(node, vp, size, layout.height)).toBeNull()
  })

  it('pans horizontally to bring an off-screen node in, keeping the zoom', () => {
    const vp = { x: 0, y: 0, zoom: 0.7 }
    const next = revealViewport(layout.nodes.at(-1)!, vp, size, layout.height)!
    expect(next.zoom).toBe(0.7)
    const sx = (layout.nodes.at(-1)!.x + node.width / 2) * next.zoom + next.x
    expect(sx).toBeCloseTo(size.width * 0.62, 0)
  })
})

describe('shortModel', () => {
  it('compacts model ids', () => {
    expect(shortModel('claude-haiku-5-5')).toBe('haiku 5.5')
    expect(shortModel(undefined)).toBeUndefined()
  })
})
