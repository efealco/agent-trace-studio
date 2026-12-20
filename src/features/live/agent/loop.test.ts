// @vitest-environment node
import { describe, expect, it } from 'vitest'
import Anthropic from '@anthropic-ai/sdk'
import { validateTrace } from '@/core/trace/validate'
import { TraceRecorder } from './recorder'
import { runAgent, type AgentRunConfig, type MessagesClient } from './loop'
import { createDemoClient } from './demoClient'
import { DEMO_PROMPT, DEMO_SCRIPT, type ScriptedTurn } from './demoScript'
import { TOOL_NAMES } from '../tools/registry'
import { createNodeWorkerFactory } from '../test/nodeWorker'

const workerFactory = await createNodeWorkerFactory()
const noSleep = async (_ms: number, signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
}

const config = (patch: Partial<AgentRunConfig> = {}): AgentRunConfig => ({
  prompt: DEMO_PROMPT,
  model: 'claude-opus-5-5',
  effort: 'high',
  maxIterations: 8,
  tools: TOOL_NAMES,
  ...patch,
})

function newRecorder() {
  return new TraceRecorder({ id: 'live-t', title: 'Loop test', model: 'claude-opus-5-5' })
}

/** Wrap a client to capture every request and optionally rewrite final messages. */
function spy(
  inner: MessagesClient,
  rewrite?: (m: Anthropic.Message, i: number) => Anthropic.Message,
) {
  const requests: Anthropic.MessageStreamParams[] = []
  const client: MessagesClient = {
    messages: {
      stream(params, options) {
        requests.push(structuredClone(params))
        const i = requests.length - 1
        const s = inner.messages.stream(params, options)
        return {
          [Symbol.asyncIterator]: () => s[Symbol.asyncIterator](),
          finalMessage: async () =>
            rewrite ? rewrite(await s.finalMessage(), i) : s.finalMessage(),
        }
      },
    },
  }
  return { client, requests }
}

async function run(
  client: MessagesClient,
  patch: Partial<AgentRunConfig> = {},
  signal = new AbortController().signal,
) {
  const recorder = newRecorder()
  const result = await runAgent({
    client,
    config: config(patch),
    recorder,
    signal,
    sdkErrors: Anthropic,
    toolContext: { workerFactory },
  })
  return { result, trace: recorder.snapshot() }
}

describe('runAgent with the scripted demo client', () => {
  it('completes the demo session with real tool results', async () => {
    const { client, requests } = spy(createDemoClient({ sleep: noSleep }))
    const { result, trace } = await run(client)
    expect(result.status).toBe('completed')
    expect(result.iterations).toBe(DEMO_SCRIPT.length)
    expect(validateTrace(trace).ok).toBe(true)

    const kinds = trace.steps.map((s) => s.kind)
    expect(kinds[0]).toBe('user')
    expect(kinds.filter((k) => k === 'tool_call')).toHaveLength(4)
    expect(kinds.filter((k) => k === 'tool_result')).toHaveLength(4)
    expect(kinds.filter((k) => k === 'thinking')).toHaveLength(4)
    expect(kinds.at(-1)).toBe('assistant')
    const results = trace.steps.filter((s) => s.kind === 'tool_result')
    expect(results.every((s) => !s.tool!.isError)).toBe(true)
    expect(trace.steps.filter((s) => s.usage)).toHaveLength(4)
    expect(trace.meta.status).toBe('completed')

    // Request shape follows the API rules for these models.
    for (const r of requests) {
      expect(r.model).toBe('claude-opus-5-5')
      expect(r.thinking).toEqual({ type: 'adaptive', display: 'summarized' })
      expect(r.output_config).toEqual({ effort: 'high' })
      expect(r).not.toHaveProperty('temperature')
      expect(r).not.toHaveProperty('tool_choice')
      expect(JSON.stringify(r)).not.toContain('budget_tokens')
      expect(r.tools?.every((t) => 'eager_input_streaming' in t && t.eager_input_streaming)).toBe(
        true,
      )
      expect(r.messages.at(-1)!.role).toBe('user') // no assistant prefill
    }
    // The full assistant content (thinking + signature) is sent back unchanged.
    const second = requests[1]!.messages
    expect(second[1]!.role).toBe('assistant')
    const blocks = second[1]!.content as Anthropic.ContentBlockParam[]
    expect(blocks[0]).toMatchObject({ type: 'thinking', signature: 'demo-signature-0' })
    expect(second[2]!.content).toEqual([
      expect.objectContaining({ type: 'tool_result', tool_use_id: 'toolu_demo_01' }),
    ])
  })

  it('stops at the max iterations cap', async () => {
    const { result, trace } = await run(createDemoClient({ sleep: noSleep }), { maxIterations: 2 })
    expect(result.status).toBe('max_iterations')
    expect(result.iterations).toBe(2)
    expect(trace.steps.at(-1)).toMatchObject({ kind: 'error' })
    expect(trace.steps.at(-1)!.content).toContain('max_iterations')
  })

  it('stops when aborted mid-stream', async () => {
    const controller = new AbortController()
    let events = 0
    const slow = createDemoClient({
      sleep: async (_ms, signal) => {
        if (++events === 40) controller.abort()
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      },
    })
    const { result, trace } = await run(slow, {}, controller.signal)
    expect(result.status).toBe('stopped')
    expect(trace.meta.status).toBe('stopped')
    expect(validateTrace(trace).ok).toBe(true)
  })

  it('returns invalid tool input as an is_error result and keeps going', async () => {
    const script: ScriptedTurn[] = [
      {
        ...DEMO_SCRIPT[0]!,
        tools: [{ id: 'toolu_bad', name: 'calculator', input: { expr: '1+1' } }],
      },
      { ...DEMO_SCRIPT[3]! },
    ]
    const { client, requests } = spy(createDemoClient({ script, sleep: noSleep }))
    const { result, trace } = await run(client)
    expect(result.status).toBe('completed')
    const res = trace.steps.find((s) => s.kind === 'tool_result')!
    expect(res.tool!.isError).toBe(true)
    expect(String(res.tool!.output)).toContain('Invalid input for calculator')
    expect(requests[1]!.messages[2]!.content).toEqual([
      expect.objectContaining({ tool_use_id: 'toolu_bad', is_error: true }),
    ])
  })

  it('records a refusal and does not run that turn’s tools', async () => {
    const demo = createDemoClient({ sleep: noSleep })
    const { client } = spy(
      demo,
      (m) =>
        ({
          ...m,
          stop_reason: 'refusal',
          stop_details: { type: 'refusal', category: 'cyber', explanation: 'Declined.' },
        }) as Anthropic.Message,
    )
    const { result, trace } = await run(client)
    expect(result.status).toBe('refused')
    expect(trace.steps.some((s) => s.kind === 'tool_result')).toBe(false)
    expect(trace.steps.at(-1)!.content).toContain('refusal')
    expect(trace.steps.at(-1)!.content).toContain('cyber')
  })

  it('never executes a tool call truncated by max_tokens', async () => {
    const { client } = spy(createDemoClient({ sleep: noSleep }), (m) => ({
      ...m,
      stop_reason: 'max_tokens',
    }))
    const { result, trace } = await run(client)
    expect(result.status).toBe('error')
    expect(trace.steps.some((s) => s.kind === 'tool_result')).toBe(false)
    expect(trace.steps.at(-1)!.content).toContain('max_tokens')
  })

  it('resumes after pause_turn by sending the assistant content back', async () => {
    const { client, requests } = spy(createDemoClient({ sleep: noSleep }), (m, i) =>
      i === 0
        ? {
            ...m,
            content: m.content.filter((b) => b.type !== 'tool_use'),
            stop_reason: 'pause_turn',
          }
        : m,
    )
    const { result } = await run(client, { maxIterations: 3 })
    expect(requests[1]!.messages.at(-1)!.role).toBe('assistant')
    expect(result.iterations).toBe(3)
  })
})

describe('runAgent error handling', () => {
  const failing = (make: () => unknown): MessagesClient => ({
    messages: {
      stream() {
        return {
          async *[Symbol.asyncIterator]() {
            yield* []
            throw make()
          },
          finalMessage: () => Promise.reject(new Error('unreachable')),
        }
      },
    },
  })
  const headers = new Headers()

  it.each([
    [
      () =>
        Anthropic.APIError.generate(
          401,
          { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
          undefined,
          headers,
        ),
      'authentication',
      'authentication_error',
    ],
    [
      () =>
        Anthropic.APIError.generate(
          429,
          { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } },
          undefined,
          headers,
        ),
      'rate_limit',
      'rate_limit_error',
    ],
    [
      () =>
        Anthropic.APIError.generate(
          529,
          { type: 'error', error: { type: 'overloaded_error', message: 'busy' } },
          undefined,
          headers,
        ),
      'overloaded',
      'overloaded_error',
    ],
    [
      () =>
        Anthropic.APIError.generate(
          500,
          { type: 'error', error: { type: 'api_error', message: 'oops' } },
          undefined,
          headers,
        ),
      'api',
      'api_error',
    ],
    [
      () => new Anthropic.APIConnectionError({ message: 'Connection error.' }),
      'connection',
      'connection_error',
    ],
  ])('records typed SDK errors as error steps (%#)', async (make, kind, type) => {
    const { result, trace } = await run(failing(make))
    expect(result.status).toBe('error')
    expect(result.error?.kind).toBe(kind)
    expect(trace.steps.at(-1)).toMatchObject({ kind: 'error' })
    expect(trace.steps.at(-1)!.content).toContain(type)
  })

  it('treats APIUserAbortError as a user stop', async () => {
    const { result } = await run(failing(() => new Anthropic.APIUserAbortError()))
    expect(result.status).toBe('stopped')
  })

  it('retries non-API stream failures (unparseable tool JSON) with a cap', async () => {
    let calls = 0
    const demo = createDemoClient({ sleep: noSleep })
    const flaky: MessagesClient = {
      messages: {
        stream(params, options) {
          if (calls++ === 0)
            return failing(() => new SyntaxError('Unexpected token in JSON')).messages.stream(
              params,
              options,
            )
          return demo.messages.stream(params, options)
        },
      },
    }
    const { result, trace } = await run(flaky)
    expect(result.status).toBe('completed')
    expect(trace.steps.some((s) => s.kind === 'error' && s.content!.includes('Retrying'))).toBe(
      true,
    )

    const { result: r2 } = await run(failing(() => new TypeError('network dropped')))
    expect(r2.status).toBe('error')
    expect(r2.error?.kind).toBe('stream')
  })
})
