// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { getSampleTraces } from '@/core/traces/samples'
import { exportTraceJson } from '@/core/trace/export'
import {
  buildShareLink,
  decodeTrace,
  encodeTrace,
  fromBase64Url,
  payloadFromHash,
  toBase64Url,
} from './codec'

const sample = getSampleTraces()[0]!

describe('share link codec', () => {
  it('round-trips a trace through gzip + base64url', async () => {
    const payload = await encodeTrace(sample)
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(payload.length).toBeLessThan(JSON.stringify(sample).length / 2)
    const decoded = await decodeTrace(payload)
    expect(exportTraceJson(decoded)).toBe(exportTraceJson(sample))
  })

  it('builds a #t= link and reads it back', async () => {
    const r = await buildShareLink(sample, 'https://example.test/agent-trace-studio')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const url = new URL(r.url)
    expect(url.pathname).toBe('/agent-trace-studio/studio')
    expect(url.searchParams.get('view')).toBe('live')
    const payload = payloadFromHash(url.hash)!
    expect((await decodeTrace(payload)).id).toBe(sample.id)
  })

  it('refuses links over the size guard', async () => {
    const r = await buildShareLink(sample, 'https://example.test/', 100)
    expect(r).toMatchObject({ ok: false, reason: 'too_large' })
  })

  it('accepts raw Anthropic transcripts in links', async () => {
    const transcript = [
      {
        request: { model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'Hi' }] },
        response: {
          content: [{ type: 'text', text: 'Hello!' }],
          usage: { input_tokens: 3, output_tokens: 2 },
        },
      },
    ]
    const bytes = new TextEncoder().encode(JSON.stringify(transcript))
    const gz = new Uint8Array(
      await new Response(
        new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')),
      ).arrayBuffer(),
    )
    const trace = await decodeTrace(toBase64Url(gz))
    expect(trace.steps.map((s) => s.kind)).toEqual(['user', 'assistant'])
  })

  it('rejects malformed, corrupted and invalid payloads', async () => {
    await expect(decodeTrace('not base64!')).rejects.toThrow(/corrupted|malformed/)
    await expect(decodeTrace(toBase64Url(new Uint8Array([1, 2, 3, 4])))).rejects.toThrow(
      /corrupted/,
    )
    const payload = await encodeTrace({ ...sample, steps: [{ id: 'x' }] } as never)
    await expect(decodeTrace(payload)).rejects.toThrow(/Invalid trace/)
  })

  it('base64url helpers are inverse', () => {
    const bytes = new Uint8Array(Array.from({ length: 300 }, (_, i) => (i * 37) % 256))
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes)
    expect(payloadFromHash('#t=abc')).toBe('abc')
    expect(payloadFromHash('#t=')).toBeNull()
    expect(payloadFromHash('#other')).toBeNull()
  })
})
