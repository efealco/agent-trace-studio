// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { validateTrace } from '@/core/trace/validate'
import { createAnthropicClient } from './client'
import { runAgent } from './loop'
import { TraceRecorder } from './recorder'
import { buildDemoMessage, scriptEvents } from './demoClient'
import { DEMO_SCRIPT } from './demoScript'

/** Mocked fetch speaking the Messages API's SSE wire format: exercises the real SDK. */
function sse(events: { event: unknown }[]): Response {
  const body = events
    .map(
      ({ event }) =>
        `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`,
    )
    .join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

describe('live run through the official SDK (mocked fetch)', () => {
  it('streams turns, runs tools and sends the key only to api.anthropic.com', async () => {
    const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = []
    const turns = [DEMO_SCRIPT[1]!, DEMO_SCRIPT[3]!] // two calculator calls, then the answer
    const fetchMock = async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      calls.push({ url, headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) })
      const i = calls.length - 1
      return sse(scriptEvents(turns[i]!, buildDemoMessage(turns[i]!, 'claude-sonnet-5-5', i)))
    }
    const { client, errors } = await createAnthropicClient('sk-ant-test-key-000000000000000000', {
      fetch: fetchMock as typeof fetch,
    })
    const recorder = new TraceRecorder({ id: 'live-sdk', title: 'SDK', model: 'claude-sonnet-5-5' })
    const result = await runAgent({
      client,
      sdkErrors: errors,
      recorder,
      signal: new AbortController().signal,
      config: {
        prompt: 'Size it',
        model: 'claude-sonnet-5-5',
        effort: 'low',
        maxIterations: 4,
        tools: ['calculator'],
      },
    })
    expect(result.status).toBe('completed')
    expect(calls).toHaveLength(2)
    for (const c of calls) {
      expect(new URL(c.url).origin).toBe('https://api.anthropic.com')
      const key = 'sk-ant-test-key-000000000000000000'
      expect([c.headers.get('x-api-key'), c.headers.get('authorization')]).toContain(
        c.headers.get('x-api-key') ? key : `Bearer ${key}`,
      )
      expect(c.body).toMatchObject({
        model: 'claude-sonnet-5-5',
        stream: true,
        thinking: { type: 'adaptive', display: 'summarized' },
        output_config: { effort: 'low' },
      })
    }
    const second = calls[1]!.body.messages as { role: string; content: unknown }[]
    expect(second[1]!.content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'thinking', signature: 'demo-signature-0' }),
      ]),
    )
    const trace = recorder.snapshot()
    expect(validateTrace(trace).ok).toBe(true)
    const results = trace.steps.filter((s) => s.kind === 'tool_result')
    expect(results.map((s) => (s.tool!.output as { result: number }).result.toFixed(1))).toEqual([
      '228.9',
      '3.6',
    ])
    expect(trace.steps.find((s) => s.usage)!.usage).toEqual({
      inputTokens: 9,
      outputTokens: 164,
      cacheReadTokens: 2_946,
      cacheWriteTokens: 612,
    })
  })

  it('surfaces a 401 as a typed authentication error step', async () => {
    const fetchMock = async () =>
      new Response(
        JSON.stringify({
          type: 'error',
          error: { type: 'authentication_error', message: 'invalid x-api-key' },
        }),
        {
          status: 401,
          headers: { 'content-type': 'application/json' },
        },
      )
    const { client, errors } = await createAnthropicClient('sk-ant-bad', {
      fetch: fetchMock as typeof fetch,
    })
    const recorder = new TraceRecorder({ id: 'live-401', title: 'SDK', model: 'claude-opus-5-5' })
    const result = await runAgent({
      client,
      sdkErrors: errors,
      recorder,
      signal: new AbortController().signal,
      config: {
        prompt: 'Hi',
        model: 'claude-opus-5-5',
        effort: 'medium',
        maxIterations: 2,
        tools: [],
      },
    })
    expect(result.status).toBe('error')
    expect(result.error).toMatchObject({ kind: 'authentication', status: 401 })
    expect(recorder.snapshot().steps.at(-1)!.content).toContain('authentication_error')
  })
})
