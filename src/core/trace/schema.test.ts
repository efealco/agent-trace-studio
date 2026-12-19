import { describe, expect, it } from 'vitest'
import { SCHEMA_VERSION, traceSchema, type TraceInput } from './schema'
import { parseTrace, validateTrace } from './validate'
import {
  buildChildrenIndex,
  listAgents,
  pairToolSteps,
  sortSteps,
  stepSummary,
  traceDurationMs,
  addUsage,
  EMPTY_USAGE,
  totalTokens,
} from './utils'
import { exportTraceJson, traceFileName } from './export'

const base = (steps: TraceInput['steps']): TraceInput => ({
  schemaVersion: SCHEMA_VERSION,
  id: 't1',
  title: 'Test',
  model: 'claude-opus-5-5',
  createdAt: '2026-12-01T00:00:00.000Z',
  steps,
})

describe('trace schema', () => {
  it('applies defaults', () => {
    const t = parseTrace(base([{ id: 'a', kind: 'user', startMs: 0, content: 'hi' }]))
    expect(t.description).toBe('')
    expect(t.tags).toEqual([])
    expect(t.meta).toEqual({})
    expect(t.steps[0]).toMatchObject({ agent: 'agent', durationMs: 0 })
  })

  it('defaults usage cache fields and tool isError', () => {
    const t = parseTrace(
      base([
        {
          id: 'a',
          kind: 'tool_call',
          startMs: 0,
          tool: { name: 'x', input: { q: [1, true, null] } },
          usage: { inputTokens: 1, outputTokens: 2 },
        },
      ]),
    )
    expect(t.steps[0]!.usage).toEqual({
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })
    expect(t.steps[0]!.tool!.isError).toBe(false)
  })

  it('rejects wrong schema version', () => {
    expect(traceSchema.safeParse({ ...base([]), schemaVersion: 2 }).success).toBe(false)
  })

  it('requires a tool object on tool steps', () => {
    const r = validateTrace(base([{ id: 'a', kind: 'tool_call', startMs: 0 }]))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]).toMatch(/steps\.0\.tool: tool_call steps require a tool object/)
  })

  it('rejects duplicate ids and unknown parents', () => {
    const r = validateTrace(
      base([
        { id: 'a', kind: 'user', startMs: 0 },
        { id: 'a', kind: 'assistant', startMs: 1 },
        { id: 'b', kind: 'assistant', startMs: 2, parentId: 'zzz' },
      ]),
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors.join('\n')).toMatch(/duplicate step id "a"/)
      expect(r.errors.join('\n')).toMatch(/unknown parentId "zzz"/)
    }
  })

  it('rejects negative times, bad kinds and bad dates', () => {
    expect(validateTrace(base([{ id: 'a', kind: 'user', startMs: -1 }])).ok).toBe(false)
    expect(validateTrace(base([{ id: 'a', kind: 'nope' as 'user', startMs: 0 }])).ok).toBe(false)
    expect(validateTrace({ ...base([]), createdAt: 'yesterday' }).ok).toBe(false)
  })

  it('parseTrace throws with readable errors and root path', () => {
    expect(() => parseTrace(null)).toThrow(/Invalid trace:\n\(root\)/)
  })
})

describe('trace utils', () => {
  const t = parseTrace(
    base([
      {
        id: 'c',
        kind: 'tool_result',
        startMs: 30,
        durationMs: 5,
        parentId: 'b',
        tool: { name: 'search', callId: 'k', output: 'ok' },
      },
      { id: 'a', kind: 'user', startMs: 0, content: 'hello   world', agent: 'main' },
      {
        id: 'b',
        kind: 'tool_call',
        startMs: 10,
        durationMs: 20,
        tool: { name: 'search', callId: 'k', input: { q: 'x' } },
        agent: 'sub',
      },
      { id: 'd', kind: 'tool_call', startMs: 10, tool: { name: 'orphan', callId: 'none' } },
      { id: 'e', kind: 'tool_result', startMs: 50, tool: { name: 'x', output: { n: 1 } } },
    ]),
  )

  it('sorts stably by start time', () => {
    expect(sortSteps(t.steps).map((s) => s.id)).toEqual(['a', 'b', 'd', 'c', 'e'])
  })

  it('computes duration and agents', () => {
    expect(traceDurationMs(t)).toBe(50)
    expect(listAgents(t)).toEqual(['agent', 'main', 'sub'])
  })

  it('pairs tool calls with results and indexes children', () => {
    expect(pairToolSteps(t.steps).get('b')?.id).toBe('c')
    expect(pairToolSteps(t.steps).has('d')).toBe(false)
    expect(
      buildChildrenIndex(t.steps)
        .get('b')
        ?.map((s) => s.id),
    ).toEqual(['c'])
  })

  it('summarizes steps', () => {
    const byId = Object.fromEntries(t.steps.map((s) => [s.id, s]))
    expect(stepSummary(byId.a!)).toBe('hello world')
    expect(stepSummary(byId.b!)).toBe('search({"q":"x"})')
    expect(stepSummary(byId.d!)).toBe('orphan()')
    expect(stepSummary(byId.c!)).toBe('ok')
    expect(stepSummary(byId.e!)).toBe('{"n":1}')
    expect(stepSummary({ ...byId.a!, content: 'x'.repeat(200) }, 10)).toHaveLength(10)
    expect(stepSummary({ ...byId.a!, content: undefined })).toBe('')
  })

  it('adds usage', () => {
    const u = addUsage(EMPTY_USAGE, { inputTokens: 5, cacheReadTokens: 2 })
    expect(u).toEqual({ inputTokens: 5, outputTokens: 0, cacheReadTokens: 2, cacheWriteTokens: 0 })
    expect(addUsage(u, undefined)).toEqual(u)
    expect(totalTokens(u)).toBe(7)
  })

  it('exports JSON that re-imports identically', () => {
    const json = exportTraceJson(t)
    expect(parseTrace(JSON.parse(json))).toEqual(t)
    expect(traceFileName({ id: 'a b/c' })).toBe('a-b-c.trace.json')
  })
})
