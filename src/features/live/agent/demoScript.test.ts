// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { executeTool } from '../tools/registry'
import { createNodeWorkerFactory } from '../test/nodeWorker'
import { DEMO_SCRIPT } from './demoScript'
import { chunkText } from './demoClient'

const workerFactory = await createNodeWorkerFactory()

describe('demo script', () => {
  const calls = DEMO_SCRIPT.flatMap((t) => t.tools ?? [])
  const final = DEMO_SCRIPT.at(-1)!.text!

  it('only uses valid inputs for real tools', async () => {
    for (const call of calls) {
      const r = await executeTool(call.name, call.input, { workerFactory })
      expect(r.ok, call.name).toBe(true)
    }
  })

  it('scripted text matches the genuine tool results', async () => {
    const out = async (id: string) => {
      const call = calls.find((c) => c.id === id)!
      const r = await executeTool(call.name, call.input, { workerFactory })
      if (!r.ok) throw new Error(r.error)
      return r.output as Record<string, unknown>
    }
    const search = (await out('toolu_demo_01')) as { results: { id: string }[] }
    expect(search.results.map((r) => r.id)).toEqual(
      expect.arrayContaining(['vec-memory-sizing', 'vec-product-quantization']),
    )
    const raw = (await out('toolu_demo_02')).result as number
    const pq = (await out('toolu_demo_03')).result as number
    expect(raw.toFixed(1)).toBe('228.9')
    expect(pq.toFixed(1)).toBe('3.6')
    const table = (await out('toolu_demo_04')).result as Record<string, number>
    expect(table).toEqual({
      'float32 + HNSW': 234.1,
      'float16 + HNSW': 119.7,
      'PQ m=96 + HNSW': 8.8,
    })
    for (const v of ['228.9 GiB', '3.6 GiB', '234.1 GiB', '119.7 GiB', '8.8 GiB', '64×']) {
      expect(final).toContain(v)
    }
  })

  it('chunks text losslessly into token-sized pieces', () => {
    const text = DEMO_SCRIPT[0]!.thinking
    const chunks = chunkText(text)
    expect(chunks.join('')).toBe(text)
    expect(Math.max(...chunks.map((c) => c.length))).toBeLessThan(16)
  })
})
