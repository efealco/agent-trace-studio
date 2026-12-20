import { getSampleTraces } from '@/core/traces/samples'
import { buildHelixLayout, kindColorOf, projectPoint } from './helixLayout'

describe('buildHelixLayout', () => {
  const trace = getSampleTraces().find((t) => t.id === 'sample-multi-agent-orchestrator')!
  const layout = buildHelixLayout(trace)

  it('creates one node per step and a strand per agent', () => {
    expect(layout.nodes).toHaveLength(trace.steps.length)
    expect(layout.strands.map((s) => s.agent).sort()).toEqual(
      ['docs-auditor', 'load-tester', 'orchestrator', 'security-reviewer'].sort(),
    )
    expect(layout.strands.filter((s) => s.depth === 1)).toHaveLength(3)
  })

  it('keeps times normalized and positions finite', () => {
    for (const n of layout.nodes) {
      expect(n.t).toBeGreaterThanOrEqual(0)
      expect(n.t).toBeLessThanOrEqual(1)
      n.pos.forEach((v) => expect(Number.isFinite(v)).toBe(true))
    }
    expect(layout.particles.length).toBeGreaterThan(1000)
    layout.particles.forEach((p) => p.pos.forEach((v) => expect(Number.isFinite(v)).toBe(true)))
  })

  it('subagent strands branch off the main helix and rejoin it', () => {
    const main = layout.strands.find((s) => s.depth === 0)!
    for (const s of layout.strands.filter((x) => x.depth === 1)) {
      const mid = (s.t0 + s.t1) / 2
      const d = Math.hypot(s.at(mid)[1] - main.at(mid)[1], s.at(mid)[2] - main.at(mid)[2])
      expect(d).toBeGreaterThan(0.5)
      const a = s.at(s.t0)
      const b = main.at(s.t0)
      expect(Math.hypot(a[1] - b[1], a[2] - b[2])).toBeLessThan(1e-6)
    }
  })

  it('maps kinds to palette keys and projects points', () => {
    expect(kindColorOf({ kind: 'subagent_end' })).toBe('subagent')
    expect(kindColorOf({ kind: 'tool_result', tool: { name: 'x', isError: true } })).toBe('error')
    expect(projectPoint([0, 0, 0])).toEqual([0, 0, 0])
  })
})
