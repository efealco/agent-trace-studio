import { describe, expect, it } from 'vitest'
import { importAnthropicTranscript, estimateResponseMs, type AnthropicExchange } from './anthropic'
import { detectFormat, importAny, importJsonText } from '.'
import { exportTraceJson } from '../export'
import { getSampleTraces } from '@/core/traces/samples'

const usage = (i: number, o: number, cr = 0, cw = 0) => ({
  input_tokens: i,
  output_tokens: o,
  cache_read_input_tokens: cr,
  cache_creation_input_tokens: cw,
})

const user1 = { role: 'user' as const, content: 'What is the weather in Paris?' }
const asst1 = {
  role: 'assistant' as const,
  content: [
    { type: 'thinking', thinking: 'Need the weather tool.' },
    { type: 'text', text: 'Let me check.' },
    { type: 'tool_use', id: 'toolu_1', name: 'get_weather', input: { city: 'Paris' } },
  ],
}
const toolResult = {
  role: 'user' as const,
  content: [
    {
      type: 'tool_result',
      tool_use_id: 'toolu_1',
      content: [{ type: 'text', text: '18°C, sunny' }],
    },
  ],
}

const transcript: AnthropicExchange[] = [
  {
    request: { model: 'claude-opus-5-5', messages: [user1] },
    response: {
      id: 'msg_1',
      model: 'claude-opus-5-5',
      content: asst1.content,
      usage: usage(20, 80, 0, 3000),
      stop_reason: 'tool_use',
    },
  },
  {
    request: { model: 'claude-opus-5-5', messages: [user1, asst1, toolResult] },
    response: {
      id: 'msg_2',
      model: 'claude-opus-5-5',
      content: [{ type: 'text', text: 'It is 18°C and sunny.' }],
      usage: usage(15, 12, 3100),
    },
  },
]

describe('importAnthropicTranscript', () => {
  const trace = importAnthropicTranscript(transcript, {
    id: 'imp',
    createdAt: '2026-12-01T00:00:00Z',
  })

  it('emits steps in conversational order', () => {
    expect(trace.steps.map((s) => s.kind)).toEqual([
      'user',
      'thinking',
      'assistant',
      'tool_call',
      'tool_result',
      'assistant',
    ])
    expect(trace.model).toBe('claude-opus-5-5')
    expect(trace.meta).toEqual({ source: 'anthropic-messages', exchanges: 2 })
  })

  it('pairs tool results with calls and resolves tool names', () => {
    const call = trace.steps[3]!
    const result = trace.steps[4]!
    expect(call.tool).toMatchObject({
      name: 'get_weather',
      callId: 'toolu_1',
      input: { city: 'Paris' },
    })
    expect(result.parentId).toBe(call.id)
    expect(result.tool).toMatchObject({
      name: 'get_weather',
      output: '18°C, sunny',
      isError: false,
    })
  })

  it('attaches usage once per response, mapping cache fields', () => {
    const withUsage = trace.steps.filter((s) => s.usage)
    expect(withUsage).toHaveLength(2)
    expect(withUsage[0]!.usage).toEqual({
      inputTokens: 20,
      outputTokens: 80,
      cacheReadTokens: 0,
      cacheWriteTokens: 3000,
    })
    expect(withUsage[1]!.usage!.cacheReadTokens).toBe(3100)
  })

  it('synthesizes monotonic timings', () => {
    const starts = trace.steps.map((s) => s.startMs)
    expect([...starts].sort((a, b) => a - b)).toEqual(starts)
    const response1 = trace.steps.slice(1, 4).reduce((a, s) => a + s.durationMs, 0)
    expect(Math.abs(response1 - estimateResponseMs(80))).toBeLessThanOrEqual(2)
  })

  it('honours explicit timings', () => {
    const t = importAnthropicTranscript([
      { ...transcript[0]!, startedAtMs: 0, durationMs: 1000 },
      { ...transcript[1]!, startedAtMs: 1500, durationMs: 500 },
    ])
    const result = t.steps.find((s) => s.kind === 'tool_result')!
    expect(result).toMatchObject({ startMs: 1000, durationMs: 500 })
    expect(t.steps.at(-1)).toMatchObject({ startMs: 1500, durationMs: 500 })
  })

  it('handles errors, redacted thinking, server tools, error results and empty responses', () => {
    const t = importAnthropicTranscript({
      title: 'Edge cases',
      exchanges: [
        {
          agent: 'bot',
          request: { messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }] },
          response: {
            model: 'claude-sonnet-5-5',
            content: [
              { type: 'redacted_thinking', data: 'xyz' },
              { type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: { query: 'q' } },
              {
                type: 'web_search_tool_result',
                tool_use_id: 'srv_1',
                content: [{ type: 'web_search_result', url: 'https://a.b' }],
              },
              { type: 'tool_use', id: 'toolu_9', name: 'run', input: {} },
              { type: 'unknown_block' },
            ],
            usage: usage(1, 2),
          },
        },
        {
          agent: 'bot',
          request: {
            messages: [
              { role: 'user', content: [{ type: 'text', text: 'go' }] },
              { role: 'assistant', content: [] },
              {
                role: 'user',
                content: [
                  { type: 'tool_result', tool_use_id: 'toolu_9', content: 'boom', is_error: true },
                ],
              },
            ],
          },
          error: { type: 'overloaded_error', message: 'Overloaded' },
        },
        {
          agent: 'bot',
          request: { messages: [] },
          response: { content: [], usage: usage(3, 0) },
        },
        { request: { messages: [] } },
      ],
    })
    expect(t.title).toBe('Edge cases')
    expect(t.model).toBe('claude-sonnet-5-5')
    const kinds = t.steps.map((s) => s.kind)
    expect(kinds).toEqual([
      'user',
      'thinking',
      'tool_call',
      'tool_result',
      'tool_call',
      'tool_result',
      'error',
      'assistant',
      'error',
    ])
    expect(t.steps[1]!.content).toMatch(/redacted/)
    expect(t.steps[3]!.tool).toMatchObject({
      name: 'web_search',
      output: [{ type: 'web_search_result', url: 'https://a.b' }],
    })
    expect(t.steps[5]!.tool).toMatchObject({ name: 'run', output: 'boom', isError: true })
    expect(t.steps[6]!.content).toBe('**overloaded_error**: Overloaded')
    expect(t.steps[7]!.usage?.inputTokens).toBe(3)
    expect(t.steps[8]!.content).toBe('Request failed')
  })

  it('rejects empty and malformed transcripts', () => {
    expect(() => importAnthropicTranscript([])).toThrow(/no exchanges/)
    expect(() => importAnthropicTranscript({ nope: true })).toThrow()
  })
})

describe('format detection', () => {
  const sample = getSampleTraces()[0]!

  it('detects formats', () => {
    expect(detectFormat(sample)).toBe('normalized')
    expect(detectFormat(transcript)).toBe('anthropic')
    expect(detectFormat({ schemaVersion: 1 })).toBe('unknown')
    expect(detectFormat(42)).toBe('unknown')
  })

  it('imports any supported format', () => {
    expect(importAny(sample).id).toBe(sample.id)
    expect(importAny(transcript).steps).toHaveLength(6)
    expect(() => importAny({ schemaVersion: 1 })).toThrow(/Invalid trace/)
    expect(() => importAny('x')).toThrow(/Unrecognized/)
  })

  it('imports JSON text', () => {
    expect(importJsonText(exportTraceJson(sample)).id).toBe(sample.id)
    expect(() => importJsonText('{nope')).toThrow(/not valid JSON/)
  })
})
