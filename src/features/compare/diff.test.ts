import type { Step } from '@/core/trace/schema'
import { getSampleTraces } from '@/core/traces/samples'
import { delta, describeChanges, diffCounts, diffSteps, foldRows, lcsAlign, stepKey } from './diff'
import { defaultCompareId } from './pick'

const st = (id: string, kind: Step['kind'], tool?: string, extra: Partial<Step> = {}): Step => ({
  id,
  agent: 'a',
  kind,
  startMs: Number(id.replace(/\D/g, '')) * 100,
  durationMs: 100,
  ...(tool ? { tool: { name: tool, isError: false } } : {}),
  ...extra,
})

describe('lcsAlign', () => {
  it('aligns the classic example', () => {
    const pairs = lcsAlign([...'ABCBDAB'], [...'BDCABA'], (x) => x)
    const matched = pairs.filter(([i, j]) => i !== null && j !== null)
    expect(matched).toHaveLength(4)
    // Every index appears exactly once and in order.
    expect(pairs.flatMap(([i]) => (i === null ? [] : [i]))).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(pairs.flatMap(([, j]) => (j === null ? [] : [j]))).toEqual([0, 1, 2, 3, 4, 5])
  })
  it('handles empty sides', () => {
    expect(lcsAlign([], ['x'], (x) => x)).toEqual([[null, 0]])
    expect(lcsAlign(['x'], [], (x) => x)).toEqual([[0, null]])
    expect(lcsAlign([], [], (x) => x)).toEqual([])
  })
})

describe('diffSteps', () => {
  it('classifies same, changed, added and removed steps', () => {
    const a = [
      st('s1', 'user'),
      st('s2', 'tool_call', 'search'),
      st('s3', 'tool_call', 'fetch'),
      st('s4', 'assistant'),
    ]
    const b = [
      st('s1', 'user'),
      st('s2', 'tool_call', 'search', { durationMs: 2000 }),
      st('s3', 'tool_call', 'calc'),
      st('s4', 'assistant'),
    ]
    const rows = diffSteps(a, b)
    expect(rows.map((r) => r.type)).toEqual(['same', 'changed', 'removed', 'added', 'same'])
    expect(rows[1]!.changes).toEqual(['20.0× slower'])
    expect(diffCounts(rows)).toEqual({ same: 2, changed: 1, added: 1, removed: 1 })
  })
  it('uses kind + tool name as key', () => {
    expect(stepKey(st('s1', 'tool_result', 'bash'))).toBe('tool_result:bash')
    expect(stepKey(st('s1', 'thinking'))).toBe('thinking')
  })
  it('describes error, input and speed changes', () => {
    const call = st('s1', 'tool_call', 'x', {
      tool: { name: 'x', input: { a: 1 }, isError: false },
    })
    expect(
      describeChanges(call, { ...call, tool: { name: 'x', input: { a: 2 }, isError: false } }),
    ).toEqual(['different input'])
    const ok = st('s2', 'tool_result', 'x')
    const bad = { ...ok, tool: { name: 'x', isError: true } }
    expect(describeChanges(ok, bad)).toEqual(['now fails'])
    expect(describeChanges(bad, ok)).toEqual(['now succeeds'])
    expect(describeChanges({ ...ok, durationMs: 3000 }, { ...ok, durationMs: 1000 })).toEqual([
      '3.0× faster',
    ])
    expect(describeChanges({ ...ok, durationMs: 100 }, { ...ok, durationMs: 300 })).toEqual([])
  })
  it('compares the failing run with the research run', () => {
    const [research, , , , failing] = getSampleTraces()
    const rows = diffSteps(failing!.steps, research!.steps)
    const c = diffCounts(rows)
    expect(c.same + c.changed + c.removed).toBe(failing!.steps.length)
    expect(c.same + c.changed + c.added).toBe(research!.steps.length)
    expect(rows[0]!.type).toBe('same') // both start with a user message
  })
})

describe('foldRows', () => {
  const same = (n: number) =>
    Array.from({ length: n }, () => ({ type: 'same' as const, changes: [] }))
  it('folds long unchanged runs, keeping context around differences', () => {
    const rows = [...same(10), { type: 'added' as const, changes: [] }, ...same(10)]
    const blocks = foldRows(rows, 2)
    expect(blocks.map((b) => (b.kind === 'collapsed' ? `c${b.count}` : b.row.type))).toEqual([
      'c8',
      'same',
      'same',
      'added',
      'same',
      'same',
      'c8',
    ])
    const open = foldRows(rows, 2, new Set([0]))
    expect(open.filter((b) => b.kind === 'collapsed')).toHaveLength(1)
  })
  it('keeps short runs open', () => {
    const add = { type: 'added' as const, changes: [] }
    expect(foldRows([add, ...same(5), add], 2).every((b) => b.kind === 'row')).toBe(true)
    // A run with no differences at all folds entirely.
    expect(foldRows(same(5), 2)).toEqual([{ kind: 'collapsed', start: 0, count: 5 }])
  })
})

describe('delta', () => {
  it('treats lower as better', () => {
    expect(delta(10, 5)).toMatchObject({ diff: -5, ratio: -0.5, verdict: 'better' })
    expect(delta(10, 15).verdict).toBe('worse')
    expect(delta(0, 3)).toMatchObject({ ratio: null, verdict: 'worse' })
    expect(delta(2, 2).verdict).toBe('same')
  })
})

describe('defaultCompareId', () => {
  const traces = getSampleTraces()
  it('pairs the failing run with the research run', () => {
    expect(defaultCompareId('sample-failing-run-recovery', traces)).toBe(
      'sample-research-vector-dbs',
    )
  })
  it('falls back to another trace', () => {
    expect(defaultCompareId('x', [{ id: 'x' }, { id: 'y' }])).toBe('y')
    expect(defaultCompareId('x', [{ id: 'x' }])).toBeNull()
  })
})
