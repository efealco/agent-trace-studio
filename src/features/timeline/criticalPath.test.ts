import type { Step } from '@/core/trace/schema'
import { getSampleTraces } from '@/core/traces/samples'
import { buildDependencies, criticalPath } from './criticalPath'

const step = (p: Partial<Step> & Pick<Step, 'id' | 'kind' | 'startMs'>): Step => ({
  agent: 'main',
  durationMs: 0,
  ...p,
})

describe('buildDependencies', () => {
  it('links sequential steps, tool results to calls and spawns to subagents', () => {
    const steps: Step[] = [
      step({ id: 'u', kind: 'user', startMs: 0 }),
      step({
        id: 'c',
        kind: 'tool_call',
        startMs: 100,
        durationMs: 100,
        tool: { name: 'spawn', callId: 'x', isError: false },
      }),
      step({ id: 'ss', kind: 'subagent_start', agent: 'sub', parentId: 'c', startMs: 210 }),
      step({
        id: 'sw',
        kind: 'assistant',
        agent: 'sub',
        parentId: 'ss',
        startMs: 220,
        durationMs: 1000,
      }),
      step({ id: 'se', kind: 'subagent_end', agent: 'sub', parentId: 'ss', startMs: 1220 }),
      step({
        id: 'r',
        kind: 'tool_result',
        parentId: 'c',
        startMs: 1300,
        tool: { name: 'spawn', callId: 'x', isError: false },
      }),
    ]
    const { deps } = buildDependencies(steps)
    expect(deps.get('u')).toEqual([])
    expect(deps.get('c')).toEqual(['u'])
    expect(deps.get('ss')).toContain('c')
    expect(deps.get('sw')).toEqual(['ss'])
    expect(deps.get('r')).toEqual(expect.arrayContaining(['c', 'se']))
  })

  it('never depends on a later step', () => {
    for (const trace of getSampleTraces()) {
      const byId = new Map(trace.steps.map((s) => [s.id, s]))
      const { deps } = buildDependencies(trace.steps)
      for (const [id, list] of deps) {
        for (const d of list)
          expect(byId.get(d)!.startMs).toBeLessThanOrEqual(byId.get(id)!.startMs)
      }
    }
  })
})

describe('criticalPath', () => {
  it('is empty for an empty trace', () => {
    expect(criticalPath([]).ids).toEqual([])
  })

  it('follows the slowest parallel branch', () => {
    const steps: Step[] = [
      step({ id: 'a', kind: 'thinking', startMs: 0, durationMs: 100 }),
      step({
        id: 'c1',
        kind: 'tool_call',
        startMs: 100,
        durationMs: 10,
        tool: { name: 'f', callId: '1', isError: false },
      }),
      step({
        id: 'c2',
        kind: 'tool_call',
        startMs: 110,
        durationMs: 10,
        tool: { name: 'g', callId: '2', isError: false },
      }),
      // Fast result, then the slow one finishing late.
      step({
        id: 'r1',
        kind: 'tool_result',
        parentId: 'c1',
        startMs: 120,
        durationMs: 50,
        tool: { name: 'f', callId: '1', isError: false },
      }),
      step({
        id: 'r2',
        kind: 'tool_result',
        parentId: 'c2',
        startMs: 170,
        durationMs: 900,
        tool: { name: 'g', callId: '2', isError: false },
      }),
      step({ id: 'z', kind: 'assistant', startMs: 1070, durationMs: 200 }),
    ]
    const cp = criticalPath(steps)
    expect(cp.ids[cp.ids.length - 1]).toBe('z')
    expect(cp.ids).toContain('r2')
    expect(cp.ids[0]).toBe('a')
    expect(cp.wallMs).toBe(1270)
    expect(cp.edges.length).toBe(cp.ids.length - 1)
  })

  it('runs through the slowest subagent in the multi-agent sample', () => {
    const trace = getSampleTraces().find((t) => t.id === 'sample-multi-agent-orchestrator')!
    const cp = criticalPath(trace.steps)
    const agents = new Set(cp.ids.map((id) => trace.steps.find((s) => s.id === id)!.agent))
    expect(agents.has('load-tester')).toBe(true)
    expect(agents.has('security-reviewer')).toBe(false)
    expect(cp.ids[0]).toBe('s1')
    expect(cp.ids[cp.ids.length - 1]).toBe('s42')
    // The path is chronological.
    const starts = cp.ids.map((id) => trace.steps.find((s) => s.id === id)!.startMs)
    expect([...starts].sort((a, b) => a - b)).toEqual(starts)
  })
})
