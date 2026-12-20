import type Anthropic from '@anthropic-ai/sdk'
import type { Json } from '@/core/trace/schema'
import { executeTool, getTool, type ToolContext } from '../tools/registry'
import { classifyError, formatErrorStep, type ClassifiedError, type SdkErrors } from './errors'
import type { RunStatus, StreamEvent, TraceRecorder } from './recorder'

/**
 * Manual, streaming agent loop (the documented "streaming manual loop"):
 * each turn is `client.messages.stream(...)`, every raw event is fed to the
 * recorder, `finalMessage()` gives the complete message, the stop reason is
 * checked, tool inputs are validated with zod and executed in the browser,
 * and the full assistant content (thinking blocks included) is sent back
 * unchanged. Works with the real SDK client or the scripted demo client.
 */
export interface MessageStreamLike extends AsyncIterable<StreamEvent> {
  finalMessage(): Promise<Anthropic.Message>
}

export interface MessagesClient {
  messages: {
    stream(
      params: Anthropic.MessageStreamParams,
      options?: { signal?: AbortSignal },
    ): MessageStreamLike
  }
}

export type Effort = 'low' | 'medium' | 'high'

export interface AgentRunConfig {
  prompt: string
  model: string
  effort: Effort
  maxIterations: number
  tools: readonly string[]
  system?: string
  maxTokens?: number
}

export interface LoopCallbacks {
  /** Something changed in the recorder (stream event, tool result...). */
  onUpdate?: () => void
  onToolStart?: (callId: string) => void
  onToolEnd?: (callId: string) => void
}

export interface RunAgentOptions extends LoopCallbacks {
  client: MessagesClient
  config: AgentRunConfig
  recorder: TraceRecorder
  signal: AbortSignal
  /** SDK error classes for typed error handling (omit for the demo client). */
  sdkErrors?: SdkErrors
  toolContext?: Omit<ToolContext, 'signal'>
  /** Consecutive non-API stream failures to retry (unparseable tool JSON, dropped connection). */
  maxStreamRetries?: number
}

export interface RunResult {
  status: Exclude<RunStatus, 'running'>
  iterations: number
  error?: ClassifiedError
  messages: Anthropic.MessageParam[]
}

export const DEFAULT_SYSTEM_PROMPT = `You are a capable assistant running inside Agent Trace Studio, a browser app that records every step of your work as a trace.
You have a few sandboxed tools that run in the visitor's browser. Use them when they help: the calculator for arithmetic, run_js for multi-step computation or data wrangling, search_docs for the bundled engineering notes (cite note ids), get_time for the current date and time.
Work in short, visible steps. When you have the answer, reply concisely in Markdown.`

export function buildParams(
  config: AgentRunConfig,
  messages: Anthropic.MessageParam[],
): Anthropic.MessageStreamParams {
  const tools = config.tools.flatMap((name) => {
    const t = getTool(name)
    return t ? [t.definition] : []
  })
  return {
    model: config.model,
    max_tokens: config.maxTokens ?? 16_000,
    system: config.system ?? DEFAULT_SYSTEM_PROMPT,
    messages,
    ...(tools.length ? { tools } : {}),
    // Adaptive thinking with summaries so the trace can show them; depth via effort.
    thinking: { type: 'adaptive', display: 'summarized' },
    output_config: { effort: config.effort },
    // Automatic prompt caching of the growing conversation prefix.
    cache_control: { type: 'ephemeral' },
  }
}

export async function runAgent(opts: RunAgentOptions): Promise<RunResult> {
  const { client, config, recorder, signal, sdkErrors } = opts
  const update = () => opts.onUpdate?.()
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: config.prompt }]
  const maxRetries = opts.maxStreamRetries ?? 2
  recorder.user(config.prompt)
  update()

  let iterations = 0
  let streamFailures = 0

  const finish = (status: RunResult['status'], error?: ClassifiedError): RunResult => {
    recorder.finish(status)
    update()
    return { status, iterations, error, messages }
  }

  while (iterations < config.maxIterations) {
    if (signal.aborted) return finish('stopped')
    iterations++
    recorder.beginTurn(iterations)
    update()

    let message: Anthropic.Message
    try {
      const stream = client.messages.stream(buildParams(config, messages), { signal })
      for await (const event of stream) {
        recorder.onEvent(event)
        update()
      }
      message = await stream.finalMessage()
      streamFailures = 0
    } catch (err) {
      recorder.abortTurn()
      const e = classifyError(err, sdkErrors, signal)
      if (e.kind === 'abort') return finish('stopped')
      if (e.kind === 'stream' && streamFailures++ < maxRetries) {
        // Unparseable tool input or a dropped connection: not an APIError, re-issue the turn.
        recorder.error(
          `${formatErrorStep(e)}\n\n_Retrying the turn (${streamFailures}/${maxRetries})._`,
        )
        iterations--
        update()
        continue
      }
      recorder.error(formatErrorStep(e))
      return finish('error', e)
    }

    recorder.endTurn(message)
    update()
    // Pass the full assistant content back unchanged (thinking blocks included).
    messages.push({ role: 'assistant', content: message.content })

    const toolUses = message.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use',
    )

    switch (message.stop_reason) {
      case 'refusal': {
        const d = message.stop_details
        recorder.error(
          [
            '**refusal** · Claude declined to continue this request.',
            d?.category ? `Category: \`${d.category}\`` : '',
            d?.explanation ?? '',
          ]
            .filter(Boolean)
            .join('\n\n'),
        )
        return finish('refused')
      }
      case 'max_tokens': {
        if (toolUses.length) {
          // A truncated tool input can still look valid: never run it.
          recorder.error(
            '**max_tokens** · The response hit the output limit in the middle of a tool call, so the call was not executed.',
          )
          return finish('error')
        }
        recorder.error('**max_tokens** · The answer was truncated at the output limit.')
        return finish('completed')
      }
      case 'model_context_window_exceeded': {
        recorder.error(
          '**model_context_window_exceeded** · The conversation no longer fits in the context window.',
        )
        return finish('error')
      }
      case 'pause_turn':
        // Server paused a long turn: send the assistant content back to resume.
        continue
      case 'tool_use':
        break
      default:
        // end_turn / stop_sequence: the agent is done.
        if (!toolUses.length) return finish('completed')
    }

    if (!toolUses.length) return finish('completed')
    if (signal.aborted) return finish('stopped')

    const results = await Promise.all(
      toolUses.map(async (block): Promise<Anthropic.ToolResultBlockParam> => {
        const startMs = recorder.elapsed()
        opts.onToolStart?.(block.id)
        update()
        const outcome = await executeTool(
          block.name,
          block.input,
          { ...opts.toolContext, signal },
          config.tools,
        )
        const output: Json = outcome.ok ? outcome.output : outcome.error
        recorder.toolResult({
          callId: block.id,
          name: block.name,
          output,
          isError: !outcome.ok,
          startMs,
          durationMs: recorder.elapsed() - startMs,
        })
        opts.onToolEnd?.(block.id)
        update()
        return {
          type: 'tool_result',
          tool_use_id: block.id,
          content: outcome.ok ? JSON.stringify(outcome.output) : outcome.error,
          ...(outcome.ok ? {} : { is_error: true }),
        }
      }),
    )
    if (signal.aborted) return finish('stopped')
    messages.push({ role: 'user', content: results })
  }

  recorder.error(
    `**max_iterations** · Stopped after ${config.maxIterations} model turn${config.maxIterations === 1 ? '' : 's'} (the iteration cap) before the agent finished.`,
  )
  return finish('max_iterations')
}
