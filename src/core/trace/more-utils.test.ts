import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseTrace } from './validate'
import { SCHEMA_VERSION, type Step } from './schema'
import { stepDepths, stepTitle, stripMarkdown, stepSummary } from './utils'
import { downloadTrace } from './export'
import { getSampleTraces } from '@/core/traces/samples'

const step = (s: Partial<Step> & Pick<Step, 'kind'>): Step => ({
  id: 'x',
  agent: 'a',
  startMs: 0,
  durationMs: 0,
  ...s,
})

describe('stepTitle', () => {
  it('titles every kind', () => {
    expect(stepTitle(step({ kind: 'user' }))).toBe('User')
    expect(stepTitle(step({ kind: 'assistant' }))).toBe('Assistant')
    expect(stepTitle(step({ kind: 'thinking' }))).toBe('Thinking')
    expect(stepTitle(step({ kind: 'error' }))).toBe('Error')
    expect(stepTitle(step({ kind: 'tool_call', tool: { name: 'bash', isError: false } }))).toBe(
      'bash',
    )
    expect(stepTitle(step({ kind: 'tool_call' }))).toBe('tool')
    expect(stepTitle(step({ kind: 'tool_result', tool: { name: 'bash', isError: true } }))).toBe(
      'bash failed',
    )
    expect(stepTitle(step({ kind: 'tool_result' }))).toBe('tool result')
    expect(stepTitle(step({ kind: 'subagent_start', agent: 'r' }))).toBe('Spawned r')
    expect(stepTitle(step({ kind: 'subagent_end', agent: 'r' }))).toBe('r finished')
  })
})

describe('stripMarkdown', () => {
  it('removes common syntax', () => {
    expect(
      stripMarkdown('## Title\n**bold** and _it_ `code` [link](http://x)\n- item\n> quote'),
    ).toBe('Title\nbold and it code link\nitem\nquote')
    expect(stripMarkdown('| a | b |\n|---|---|\n| 1 | 2 |').replace(/\s+/g, ' ').trim()).toBe(
      'a b 1 2',
    )
    expect(stripMarkdown('before ```js\ncode\n``` after')).toBe('before   after')
    expect(stepSummary(step({ kind: 'assistant', content: '**Fixed** ✅' }))).toBe('Fixed ✅')
  })
})

describe('stepDepths', () => {
  it('counts subagent_start ancestors and survives cycles', () => {
    const multi = getSampleTraces().find((t) => t.id === 'sample-multi-agent-orchestrator')!
    const depths = stepDepths(multi.steps)
    const start = multi.steps.find((s) => s.kind === 'subagent_start')!
    expect(depths.get(start.id)).toBe(0)
    const child = multi.steps.find((s) => s.parentId === start.id)!
    expect(depths.get(child.id)).toBe(1)
    const cyclic = [
      step({ id: 'a', kind: 'user', parentId: 'b' }),
      step({ id: 'b', kind: 'subagent_start', parentId: 'a' }),
    ]
    expect(() => stepDepths(cyclic)).not.toThrow()
  })
})

describe('downloadTrace', () => {
  afterEach(() => vi.restoreAllMocks())
  it('creates and clicks an object-URL link', () => {
    vi.useFakeTimers()
    const create = vi.fn(() => 'blob:x')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const trace = parseTrace({
      schemaVersion: SCHEMA_VERSION,
      id: 'dl',
      title: 'DL',
      model: 'm',
      createdAt: '2026-01-01T00:00:00Z',
      steps: [],
    })
    downloadTrace(trace)
    expect(create).toHaveBeenCalled()
    expect(click).toHaveBeenCalled()
    vi.runAllTimers()
    expect(revoke).toHaveBeenCalledWith('blob:x')
    vi.useRealTimers()
  })
})
