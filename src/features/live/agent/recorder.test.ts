import { describe, expect, it } from 'vitest'
import { validateTrace } from '@/core/trace/validate'
import { TraceRecorder, type StreamEvent } from './recorder'
import { buildDemoMessage, scriptEvents } from './demoClient'
import type { ScriptedTurn } from './demoScript'

function clock() {
  let t = 1_000
  return { now: () => t, tick: (ms: number) => (t += ms) }
}

const turn: ScriptedTurn = {
  ttftMs: 500,
  thinking: 'Plan: search the notes, then answer.',
  text: 'Searching our notes.',
  tools: [{ id: 'toolu_1', name: 'search_docs', input: { query: 'hnsw memory' } }],
  usage: { input: 12, output: 80, cacheRead: 100, cacheWrite: 2_000 },
}

function recorder(c = clock()) {
  return new TraceRecorder({
    id: 'live-test',
    title: 'Test run',
    model: 'claude-opus-5-5',
    now: c.now,
    createdAt: '2026-12-19T10:00:00.000Z',
    meta: { source: 'live' },
  })
}

describe('TraceRecorder', () => {
  it('turns a mock stream into thinking, assistant and tool_call steps with real timings', () => {
    const c = clock()
    const r = recorder(c)
    r.user('How big is the index?')
    c.tick(50)
    r.beginTurn(1)
    const message = buildDemoMessage(turn, 'claude-opus-5-5', 0)
    for (const { delayMs, event } of scriptEvents(turn, message)) {
      c.tick(delayMs)
      r.onEvent(event)
    }
    r.endTurn(message)
    c.tick(5)
    const start = r.elapsed()
    c.tick(30)
    r.toolResult({
      callId: 'toolu_1',
      name: 'search_docs',
      output: { results: [] },
      isError: false,
      startMs: start,
      durationMs: 30,
    })
    r.finish('completed')

    const trace = r.snapshot()
    expect(validateTrace(trace).ok).toBe(true)
    expect(trace.steps.map((s) => s.kind)).toEqual([
      'user',
      'thinking',
      'assistant',
      'tool_call',
      'tool_result',
    ])
    const [user, thinking, text, call, result] = trace.steps
    expect(user!.startMs).toBe(0)
    expect(thinking!.content).toBe(turn.thinking)
    expect(thinking!.startMs).toBeGreaterThanOrEqual(550) // request at 50 + ttft 500
    expect(thinking!.durationMs).toBeGreaterThan(0)
    expect(text!.content).toBe('Searching our notes.')
    expect(text!.startMs).toBeGreaterThanOrEqual(thinking!.startMs + thinking!.durationMs)
    expect(call!.tool).toEqual({
      name: 'search_docs',
      callId: 'toolu_1',
      input: { query: 'hnsw memory' },
      isError: false,
    })
    expect(result!.parentId).toBe(call!.id)
    expect(result!.durationMs).toBe(30)
    // Usage (cache fields included) attached once, to the first step of the response.
    expect(thinking!.usage).toEqual({
      inputTokens: 12,
      outputTokens: 80,
      cacheReadTokens: 100,
      cacheWriteTokens: 2_000,
    })
    expect(trace.steps.filter((s) => s.usage)).toHaveLength(1)
    expect(trace.meta).toMatchObject({ status: 'completed', iterations: 1, source: 'live' })
    expect((trace.meta.turns as { ttftMs: number }[])[0]!.ttftMs).toBe(500)
  })

  it('streams text token by token and exposes partial tool JSON while open', () => {
    const c = clock()
    const r = recorder(c)
    r.beginTurn(1)
    const ev = (e: unknown) => r.onEvent(e as StreamEvent)
    ev({
      type: 'message_start',
      message: {
        usage: {
          input_tokens: 10,
          output_tokens: 1,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      },
    })
    ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } })
    ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hel' } })
    c.tick(20)
    ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'lo' } })
    let snap = r.snapshot()
    expect(snap.steps[0]!.content).toBe('Hello')
    expect(r.openStepIds()).toEqual([snap.steps[0]!.id])
    // Output tokens are estimated while streaming.
    expect(snap.steps[0]!.usage!.outputTokens).toBeGreaterThanOrEqual(1)
    ev({ type: 'content_block_stop', index: 0 })
    ev({
      type: 'content_block_start',
      index: 1,
      content_block: { type: 'tool_use', id: 'toolu_x', name: 'calculator', input: {} },
    })
    ev({
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'input_json_delta', partial_json: '{"expres' },
    })
    const callId = r.snapshot().steps[1]!.id
    expect(r.partialInput(callId)).toBe('{"expres')
    ev({
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'input_json_delta', partial_json: 'sion":"1+1"}' },
    })
    ev({ type: 'content_block_stop', index: 1 })
    expect(r.getStep(callId)!.tool!.input).toEqual({ expression: '1+1' })
    expect(r.partialInput(callId)).toBeUndefined()
    ev({
      type: 'message_delta',
      delta: { stop_reason: 'tool_use' },
      usage: {
        output_tokens: 42,
        input_tokens: null,
        cache_read_input_tokens: null,
        cache_creation_input_tokens: null,
      },
    })
    snap = r.snapshot()
    expect(snap.steps[0]!.usage).toEqual({
      inputTokens: 10,
      outputTokens: 42,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    })
  })

  it('keeps unchanged steps by reference between snapshots', () => {
    const r = recorder()
    r.user('hi')
    const a = r.snapshot()
    r.error('**boom**')
    const b = r.snapshot()
    expect(b.steps[0]).toBe(a.steps[0])
    expect(b.steps).toHaveLength(2)
    expect(b.steps[1]!.kind).toBe('error')
  })

  it('closes open blocks when a turn is aborted', () => {
    const c = clock()
    const r = recorder(c)
    r.beginTurn(1)
    r.onEvent({
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 't1', name: 'run_js', input: {} },
    } as StreamEvent)
    r.onEvent({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'input_json_delta', partial_json: '{"code":"ret' },
    } as StreamEvent)
    c.tick(100)
    r.abortTurn()
    r.finish('stopped')
    const s = r.snapshot()
    expect(r.openStepIds()).toEqual([])
    expect(s.steps[0]!.durationMs).toBe(100)
    expect(s.steps[0]!.tool!.input).toBe('{"code":"ret') // partial input kept verbatim
    expect(s.meta.status).toBe('stopped')
    expect(validateTrace(s).ok).toBe(true)
  })

  it('records redacted thinking and ignores unknown blocks', () => {
    const r = recorder()
    r.beginTurn(1)
    r.onEvent({
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'redacted_thinking', data: 'xx' },
    } as StreamEvent)
    r.onEvent({
      type: 'content_block_start',
      index: 1,
      content_block: { type: 'web_search_tool_result', tool_use_id: 'a', content: [] },
    } as unknown as StreamEvent)
    expect(r.snapshot().steps.map((s) => s.kind)).toEqual(['thinking'])
  })
})
