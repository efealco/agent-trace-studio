import { describe, expect, it } from 'vitest'
import type { Step } from '@/core/trace/schema'
import { buildTimeline } from '@/core/playback/timeline'
import { getSampleTraces } from '@/core/traces/samples'
import { getGraphLayout, layoutTrace, navigate, NODE_H, PAIR_GAP } from './layout'
import { syntheticTrace } from './synthetic'

const sample = (id: string) => getSampleTraces().find((t) => t.id === id)!
const overlaps = (a: { x: number; width: number }, b: { x: number; width: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width

function step(p: Partial<Step> & Pick<Step, 'id' | 'kind' | 'startMs'>): Step {
  return { agent: 'agent', durationMs: 100, ...p } as Step
}

describe('layoutTrace', () => {
  it('lays every sample out with one lane per agent and no overlaps', () => {
    for (const trace of getSampleTraces()) {
      const layout = layoutTrace(trace.steps)
      const agents = new Set(trace.steps.map((s) => s.agent))
      expect(layout.nodes).toHaveLength(trace.steps.length)
      expect(layout.lanes.map((l) => l.agent).sort()).toEqual([...agents].sort())
      for (const lane of layout.lanes) {
        const ns = lane.nodeIds.map((id) => layout.nodeById.get(id)!)
        for (let i = 1; i < ns.length; i++) {
          expect(ns[i]!.x).toBeGreaterThanOrEqual(ns[i - 1]!.x + ns[i - 1]!.width)
          expect(overlaps(ns[i]!, ns[i - 1]!)).toBe(false)
        }
        for (const n of ns) {
          expect(n.y).toBeGreaterThanOrEqual(lane.y)
          expect(n.y + NODE_H).toBeLessThanOrEqual(lane.y + lane.height)
        }
      }
      for (const e of layout.edges) expect(e.path).toMatch(/^M[-\d.]+,[-\d.]+ [LC]/)
    }
  })

  it('keeps chronological order across lanes (compressed time)', () => {
    const { nodes } = layoutTrace(sample('sample-multi-agent-orchestrator').steps)
    for (const a of nodes) {
      for (const b of nodes) {
        if (a.step.startMs < b.step.startMs) expect(a.x).toBeLessThanOrEqual(b.x)
      }
    }
  })

  it('indexes nodes like the playback timeline', () => {
    const trace = sample('sample-multi-agent-orchestrator')
    const timeline = buildTimeline(trace)
    const layout = layoutTrace(trace.steps)
    for (const n of layout.nodes) expect(timeline.indexById.get(n.id)).toBe(n.index)
  })

  it('orders lanes along the spawn tree and shows parallel subagents in parallel', () => {
    const layout = layoutTrace(sample('sample-multi-agent-orchestrator').steps)
    expect(layout.lanes[0]!.agent).toBe('orchestrator')
    expect(layout.lanes[0]!.depth).toBe(0)
    const subLanes = layout.lanes.slice(1)
    expect(subLanes.map((l) => l.agent)).toEqual([
      'security-reviewer',
      'docs-auditor',
      'load-tester',
    ])
    expect(subLanes.every((l) => l.depth === 1)).toBe(true)

    // Three regions whose horizontal extents overlap: they ran at the same time.
    expect(layout.regions).toHaveLength(3)
    const [a, b, c] = layout.regions
    expect(overlaps(a!, b!) && overlaps(b!, c!) && overlaps(a!, c!)).toBe(true)
    for (const g of layout.regions) {
      expect(g.endIndex).toBeGreaterThan(g.startIndex)
      expect(g.spawnId).toBeDefined()
      expect(g.joinId).toBeDefined()
      // Region encloses its steps.
      for (const id of g.stepIds) {
        const n = layout.nodeById.get(id)!
        expect(n.regionId).toBe(g.id)
        expect(n.x).toBeGreaterThanOrEqual(g.x)
        expect(n.x + n.width).toBeLessThanOrEqual(g.x + g.width)
        expect(n.y).toBeGreaterThanOrEqual(g.y)
        expect(n.y + n.height).toBeLessThanOrEqual(g.y + g.height)
      }
    }

    const kinds = new Set(layout.edges.map((e) => e.kind))
    expect(kinds).toEqual(new Set(['flow', 'pair', 'spawn', 'join']))
    expect(layout.edges.filter((e) => e.kind === 'spawn')).toHaveLength(3)
    expect(layout.edges.filter((e) => e.kind === 'join')).toHaveLength(3)
  })

  it('packs a tool result tight against its call and relates them for hover', () => {
    const steps = [
      step({ id: 'u', kind: 'user', startMs: 0, durationMs: 0 }),
      step({
        id: 'c',
        kind: 'tool_call',
        startMs: 10,
        tool: { name: 'bash', callId: 't1', isError: false },
      }),
      step({
        id: 'r',
        kind: 'tool_result',
        startMs: 120,
        parentId: 'c',
        tool: { name: 'bash', callId: 't1', isError: false },
      }),
      step({ id: 'a', kind: 'assistant', startMs: 300 }),
    ]
    const layout = layoutTrace(steps)
    const c = layout.nodeById.get('c')!
    const r = layout.nodeById.get('r')!
    expect(r.x - (c.x + c.width)).toBe(PAIR_GAP)
    expect(c.pairId).toBe('r')
    expect(layout.related.get('c')).toEqual(new Set(['r']))
    expect(layout.edges.find((e) => e.source === 'c' && e.target === 'r')!.kind).toBe('pair')
  })

  it('arcs over non-adjacent tool pairs and labels long idle gaps', () => {
    const steps = [
      step({
        id: 'c1',
        kind: 'tool_call',
        startMs: 0,
        tool: { name: 'a', callId: '1', isError: false },
      }),
      step({
        id: 'c2',
        kind: 'tool_call',
        startMs: 100,
        tool: { name: 'b', callId: '2', isError: false },
      }),
      step({
        id: 'r1',
        kind: 'tool_result',
        startMs: 200,
        parentId: 'c1',
        tool: { name: 'a', callId: '1', isError: false },
      }),
      step({
        id: 'r2',
        kind: 'tool_result',
        startMs: 300,
        parentId: 'c2',
        tool: { name: 'b', callId: '2', isError: true },
      }),
    ]
    const layout = layoutTrace(steps)
    const arc = layout.edges.find((e) => e.id === 'pair:c1->r1')!
    expect(arc.path).toContain('C')
    expect(layout.edges.find((e) => e.id === 'pair:c2->r2')).toBeDefined()
  })

  it('handles empty traces and agents without subagent markers', () => {
    expect(layoutTrace([]).nodes).toEqual([])
    const layout = layoutTrace([
      step({ id: 'a', kind: 'assistant', startMs: 0, agent: 'planner' }),
      step({ id: 'b', kind: 'assistant', startMs: 50, agent: 'writer', parentId: 'a' }),
    ])
    expect(layout.lanes).toHaveLength(2)
    expect(layout.regions).toHaveLength(0)
    expect(layout.edges.map((e) => e.kind)).toEqual(['spawn'])
  })

  it('memoizes per steps array', () => {
    const steps = sample('sample-coding-fix-test').steps
    expect(getGraphLayout(steps)).toBe(getGraphLayout(steps))
  })
})

describe('navigate', () => {
  const layout = layoutTrace(sample('sample-multi-agent-orchestrator').steps)
  const orch = layout.lanes[0]!.nodeIds

  it('walks lanes and jumps between them', () => {
    expect(navigate(layout, null, 'right')).toBe(layout.nodes[0]!.id)
    expect(navigate(layout, orch[0]!, 'right')).toBe(orch[1])
    expect(navigate(layout, orch[1]!, 'left')).toBe(orch[0])
    expect(navigate(layout, orch[0]!, 'left')).toBe(orch[0])
    expect(navigate(layout, null, 'last')).toBe(layout.nodes.at(-1)!.id)
    expect(navigate(layout, orch[1]!, 'first')).toBe(layout.nodes[0]!.id)
    const down = navigate(layout, layout.regions[0]!.spawnId!, 'down')!
    expect(layout.nodeById.get(down)!.lane).toBe(1)
    expect(layout.nodeById.get(navigate(layout, down, 'up')!)!.lane).toBe(0)
  })
})

describe('performance', () => {
  it('lays out a 500-step multi-agent trace fast', () => {
    const trace = syntheticTrace(500)
    expect(trace.steps.length).toBeGreaterThanOrEqual(500)
    layoutTrace(trace.steps) // warm up the JIT
    const t0 = performance.now()
    const layout = layoutTrace(trace.steps)
    const ms = performance.now() - t0
    expect(layout.nodes).toHaveLength(trace.steps.length)
    expect(layout.lanes).toHaveLength(4)
    expect(ms).toBeLessThan(100)
  })
})
