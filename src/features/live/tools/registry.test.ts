import { describe, expect, it } from 'vitest'
import { executeTool, getTool, TOOLS } from './registry'
import { searchDocs } from './searchDocs'

describe('tool definitions', () => {
  it('declares strict JSON schemas with eager input streaming', () => {
    for (const t of TOOLS) {
      expect(t.definition.name).toBe(t.name)
      expect(t.definition.eager_input_streaming).toBe(true)
      expect(t.definition.input_schema.type).toBe('object')
      expect(t.definition.input_schema.additionalProperties).toBe(false)
      expect(t.definition.description!.length).toBeGreaterThan(40)
    }
  })
})

describe('zod validation of tool inputs', () => {
  it('runs valid input', async () => {
    await expect(executeTool('calculator', { expression: '6*7' })).resolves.toEqual({
      ok: true,
      output: { expression: '6*7', result: 42 },
    })
  })

  it.each([
    ['calculator', {}, 'expression'],
    ['calculator', { expression: 42 }, 'expression'],
    ['calculator', { expression: '1+1', extra: true }, 'extra'],
    ['calculator', { expression: '   ' }, 'must not be empty'],
    ['search_docs', { query: 'x' }, 'too short'],
    ['search_docs', { query: 'hnsw', top_k: 9 }, 'top_k'],
    ['run_js', { code: 'return 1', timeout_ms: 60_000 }, 'timeout_ms'],
    ['get_time', { timezone: 'Mars/Olympus' }, 'IANA'],
    ['get_time', 'now', 'input'],
  ])('%s rejects %j', async (name, input, message) => {
    const r = await executeTool(name, input)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toContain(`Invalid input for ${name}`)
      expect(r.error).toContain(message)
    }
  })

  it('rejects unknown and disabled tools', async () => {
    expect(await executeTool('rm_rf', {})).toEqual({ ok: false, error: 'Unknown tool "rm_rf"' })
    const r = await executeTool('calculator', { expression: '1' }, {}, ['get_time'])
    expect(r.ok).toBe(false)
  })

  it('turns runtime failures into errors (never throws)', async () => {
    const r = await executeTool('calculator', { expression: '1/0' })
    expect(r).toEqual({ ok: false, error: 'Division by zero' })
  })

  it('get_time honours the time zone and the injected clock', async () => {
    const now = () => new Date('2026-12-19T12:00:00Z')
    const r = await executeTool('get_time', { timezone: 'Asia/Tokyo' }, { now })
    expect(r).toMatchObject({
      ok: true,
      output: { iso: '2026-12-19T12:00:00.000Z', timezone: 'Asia/Tokyo', unix: 1797681600 },
    })
    if (r.ok) expect(String((r.output as { local: string }).local)).toContain('9:00:00 PM')
  })

  it('exposes tools by name', () => {
    expect(getTool('search_docs')?.label).toBe('Search docs')
    expect(getTool('nope')).toBeUndefined()
  })
})

describe('search_docs (BM25)', () => {
  it('ranks the most relevant note first', () => {
    expect(searchDocs('product quantization codebook')[0]?.id).toBe('vec-product-quantization')
    expect(searchDocs('prompt caching cost for agents')[0]?.id).toBe('agent-prompt-caching')
    expect(searchDocs('filtered search recall selective')[0]?.id).toBe('vec-filtering')
  })

  it('respects top_k, returns snippets and handles empty queries', () => {
    const hits = searchDocs('vector database memory', 2)
    expect(hits).toHaveLength(2)
    expect(hits[0]!.snippet.length).toBeGreaterThan(20)
    expect(hits[0]!.score).toBeGreaterThanOrEqual(hits[1]!.score)
    expect(searchDocs('the and of')).toEqual([])
    expect(searchDocs('zzzqqq')).toEqual([])
  })
})
