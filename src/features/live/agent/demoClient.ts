import type Anthropic from '@anthropic-ai/sdk'
import type { MessagesClient, MessageStreamLike } from './loop'
import type { StreamEvent } from './recorder'
import { DEMO_SCRIPT, type ScriptedTurn } from './demoScript'

/**
 * A scripted stand-in for `client.messages.stream()`. It emits the same raw
 * stream events as the Messages API (message_start, content_block_start /
 * delta / stop, message_delta, message_stop) with realistic pacing, so the
 * demo exercises exactly the same loop and recorder as a real run. No network.
 */
export interface DemoClientOptions {
  script?: readonly ScriptedTurn[]
  /** Playback speed multiplier (2 = twice as fast). */
  speed?: number
  /** Override the sleep function (tests pass a no-op). */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** Split text into token-ish chunks (2–7 chars, breaking after spaces when possible). */
export function chunkText(text: string, seed = 1): string[] {
  const out: string[] = []
  let i = 0
  let s = seed
  while (i < text.length) {
    s = (s * 9301 + 49297) % 233280
    const size = 2 + (s % 6)
    let end = Math.min(text.length, i + size)
    const space = text.indexOf(' ', i + 1)
    if (space > 0 && space < end + 3) end = Math.min(text.length, space + 1)
    out.push(text.slice(i, end))
    i = end
  }
  return out
}

export function buildDemoMessage(
  turn: ScriptedTurn,
  model: string,
  index: number,
): Anthropic.Message {
  const content: unknown[] = [
    { type: 'thinking', thinking: turn.thinking, signature: `demo-signature-${index}` },
  ]
  if (turn.text) content.push({ type: 'text', text: turn.text, citations: null })
  for (const t of turn.tools ?? [])
    content.push({
      type: 'tool_use',
      id: t.id,
      name: t.name,
      input: t.input,
      caller: { type: 'direct' },
    })
  return {
    id: `msg_demo_${index + 1}`,
    type: 'message',
    role: 'assistant',
    model,
    content,
    stop_reason: turn.tools?.length ? 'tool_use' : 'end_turn',
    stop_sequence: null,
    stop_details: null,
    container: null,
    usage: {
      input_tokens: turn.usage.input,
      output_tokens: turn.usage.output,
      cache_read_input_tokens: turn.usage.cacheRead,
      cache_creation_input_tokens: turn.usage.cacheWrite,
      cache_creation: null,
      inference_geo: null,
      output_tokens_details: null,
      server_tool_use: null,
      service_tier: 'standard',
    },
  } as unknown as Anthropic.Message
}

/** The ordered raw events (with delays at 1x) for one scripted turn. */
export function scriptEvents(
  turn: ScriptedTurn,
  message: Anthropic.Message,
): { delayMs: number; event: StreamEvent }[] {
  const events: { delayMs: number; event: StreamEvent }[] = []
  const add = (delayMs: number, event: unknown) =>
    events.push({ delayMs, event: event as StreamEvent })
  add(turn.ttftMs, {
    type: 'message_start',
    message: {
      ...message,
      content: [],
      stop_reason: null,
      usage: { ...message.usage, output_tokens: 1 },
    },
  })
  message.content.forEach((block, index) => {
    if (block.type === 'thinking') {
      add(40, {
        type: 'content_block_start',
        index,
        content_block: { type: 'thinking', thinking: '', signature: '' },
      })
      chunkText(block.thinking, index + 3).forEach((text) =>
        add(14, {
          type: 'content_block_delta',
          index,
          delta: { type: 'thinking_delta', thinking: text },
        }),
      )
      add(10, {
        type: 'content_block_delta',
        index,
        delta: { type: 'signature_delta', signature: block.signature },
      })
    } else if (block.type === 'text') {
      add(120, {
        type: 'content_block_start',
        index,
        content_block: { type: 'text', text: '', citations: null },
      })
      chunkText(block.text, index + 7).forEach((text) =>
        add(26, { type: 'content_block_delta', index, delta: { type: 'text_delta', text } }),
      )
    } else if (block.type === 'tool_use') {
      add(140, {
        type: 'content_block_start',
        index,
        content_block: {
          type: 'tool_use',
          id: block.id,
          name: block.name,
          input: {},
          caller: { type: 'direct' },
        },
      })
      chunkText(JSON.stringify(block.input), index + 11).forEach((partial_json) =>
        add(18, {
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json },
        }),
      )
    }
    add(30, { type: 'content_block_stop', index })
  })
  add(60, {
    type: 'message_delta',
    delta: {
      stop_reason: message.stop_reason,
      stop_sequence: null,
      stop_details: null,
      container: null,
    },
    usage: {
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
      cache_read_input_tokens: message.usage.cache_read_input_tokens,
      cache_creation_input_tokens: message.usage.cache_creation_input_tokens,
      output_tokens_details: null,
      server_tool_use: null,
    },
  })
  add(10, { type: 'message_stop' })
  return events
}

export function createDemoClient(options: DemoClientOptions = {}): MessagesClient {
  const script = options.script ?? DEMO_SCRIPT
  const speed = Math.max(0.25, options.speed ?? 1)
  const sleep = options.sleep ?? abortableSleep

  return {
    messages: {
      stream(params, requestOptions): MessageStreamLike {
        const index = params.messages.filter((m) => m.role === 'assistant').length
        const turn = script[Math.min(index, script.length - 1)]!
        const message = buildDemoMessage(turn, params.model, index)
        const events = scriptEvents(turn, message)
        const signal = requestOptions?.signal
        let done: Promise<void> | null = null

        async function* iterate(): AsyncGenerator<StreamEvent> {
          for (const { delayMs, event } of events) {
            await sleep(delayMs / speed, signal)
            yield event
          }
        }
        const generator = iterate()

        return {
          [Symbol.asyncIterator]: () => generator,
          async finalMessage() {
            // Drain anything not consumed by the caller, then resolve.
            done ??= (async () => {
              for await (const _event of generator) {
                /* drain */
              }
            })()
            await done
            return message
          },
        }
      },
    },
  }
}
