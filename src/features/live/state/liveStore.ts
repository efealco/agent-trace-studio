import { create } from 'zustand'
import type { Trace } from '@/core/trace/schema'
import { parseTrace } from '@/core/trace/validate'
import { usePlaybackStore } from '@/core/playback/store'
import { useTraceLibrary } from '@/core/traces/registry'
import { TraceRecorder, type RunStatus } from '../agent/recorder'
import { runAgent, type AgentRunConfig, type MessagesClient } from '../agent/loop'
import { createDemoClient } from '../agent/demoClient'
import { DEMO_PROMPT } from '../agent/demoScript'
import type { ClassifiedError, SdkErrors } from '../agent/errors'
import { TOOL_NAMES } from '../tools/registry'

/**
 * Live-run state, shared by the Live view and kept at module level so a run
 * keeps streaming (and keeps updating the library) when the visitor switches
 * to the Steps, Graph or Timeline views mid-run.
 */
export type RunMode = 'demo' | 'live'

export interface LiveState {
  status: RunStatus | 'idle' | 'starting'
  mode: RunMode
  trace: Trace | null
  /** Partial tool-input JSON for tool_use steps still streaming. */
  partials: Record<string, string>
  openStepIds: string[]
  runningTools: string[]
  error: ClassifiedError | null
}

export const useLiveStore = create<LiveState>()(() => ({
  status: 'idle',
  mode: 'demo',
  trace: null,
  partials: {},
  openStepIds: [],
  runningTools: [],
  error: null,
}))

let controller: AbortController | null = null

export interface StartRunOptions {
  mode: RunMode
  config: AgentRunConfig
  /** Required for `live` mode. */
  apiKey?: string
  /** Demo playback speed. */
  speed?: number
  /** Called once the run's trace exists in the library (select it in the studio). */
  onTraceCreated?: (id: string) => void
  /** Test seams. */
  createClient?: (apiKey: string) => Promise<{ client: MessagesClient; errors: SdkErrors }>
  demoClient?: MessagesClient
  libraryIntervalMs?: number
}

export function isRunning(status: LiveState['status']): boolean {
  return status === 'running' || status === 'starting'
}

/** Push a snapshot to the trace library (and keep studio playback at the live edge). */
function publish(trace: Trace): void {
  const playback = usePlaybackStore.getState()
  // Load first with atEnd so the studio's own loader sees the same object and skips its reset.
  if (playback.trace?.id === trace.id) playback.loadTrace(trace, { atEnd: true })
  useTraceLibrary.getState().addTrace(trace)
}

function rafThrottle(fn: () => void): { schedule: () => void; flush: () => void } {
  let pending = false
  const raf =
    globalThis.requestAnimationFrame ?? ((cb: FrameRequestCallback) => setTimeout(() => cb(0), 16))
  return {
    schedule: () => {
      if (pending) return
      pending = true
      raf(() => {
        pending = false
        fn()
      })
    },
    flush: () => {
      pending = false
      fn()
    },
  }
}

function intervalThrottle(fn: () => void, ms: number): { schedule: () => void; flush: () => void } {
  let last = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    timer = null
    last = Date.now()
    fn()
  }
  return {
    schedule: () => {
      if (timer) return
      const wait = Math.max(0, ms - (Date.now() - last))
      timer = setTimeout(run, wait)
    },
    flush: () => {
      if (timer) clearTimeout(timer)
      run()
    },
  }
}

export function runTitle(mode: RunMode, prompt: string): string {
  if (mode === 'demo') return 'Simulated run: vector index memory sizing'
  const oneLine = prompt.replace(/\s+/g, ' ').trim()
  return `Live: ${oneLine.length > 64 ? `${oneLine.slice(0, 63)}…` : oneLine}`
}

export async function startRun(opts: StartRunOptions): Promise<void> {
  if (isRunning(useLiveStore.getState().status)) return
  const { mode } = opts
  const config: AgentRunConfig =
    mode === 'demo'
      ? {
          ...opts.config,
          prompt: DEMO_PROMPT,
          tools: TOOL_NAMES,
          maxIterations: Math.max(opts.config.maxIterations, 6),
        }
      : opts.config
  controller = new AbortController()
  const signal = controller.signal
  useLiveStore.setState({
    status: 'starting',
    mode,
    trace: null,
    partials: {},
    openStepIds: [],
    runningTools: [],
    error: null,
  })

  let client: MessagesClient
  let sdkErrors: SdkErrors | undefined
  try {
    if (mode === 'live') {
      if (!opts.apiKey) throw new Error('An API key is required for a live run')
      const create = opts.createClient ?? (await import('../agent/client')).createAnthropicClient
      const created = await create(opts.apiKey)
      client = created.client
      sdkErrors = created.errors
    } else {
      client = opts.demoClient ?? createDemoClient({ speed: opts.speed })
    }
  } catch (e) {
    useLiveStore.setState({
      status: 'error',
      error: { kind: 'connection', type: 'client_error', message: (e as Error).message },
    })
    return
  }

  const stamp = new Date()
  const recorder = new TraceRecorder({
    id: `${mode}-${stamp.getTime().toString(36)}`,
    title: runTitle(mode, config.prompt),
    description:
      mode === 'demo'
        ? 'Simulated live run: a scripted, recorded-style session streamed through the real recorder. Tool results are computed in your browser; no API calls were made.'
        : `Live agent run recorded in the browser with ${config.model} (effort ${config.effort}).`,
    model: config.model,
    tags: mode === 'demo' ? ['simulated', 'live-run'] : ['live-run'],
    createdAt: stamp.toISOString(),
    meta: {
      source: mode === 'demo' ? 'live-demo' : 'live',
      simulated: mode === 'demo',
      effort: config.effort,
      maxIterations: config.maxIterations,
      tools: [...config.tools],
    },
  })

  const pushUi = rafThrottle(() => {
    const trace = recorder.snapshot()
    const open = recorder.openStepIds()
    const partials: Record<string, string> = {}
    for (const id of open) {
      const p = recorder.partialInput(id)
      if (p !== undefined) partials[id] = p
    }
    useLiveStore.setState({ trace, partials, openStepIds: open })
  })
  const pushLibrary = intervalThrottle(
    () => publish(recorder.snapshot()),
    opts.libraryIntervalMs ?? 250,
  )

  useLiveStore.setState({ status: 'running' })
  publish(recorder.snapshot())
  opts.onTraceCreated?.(recorder.snapshot().id)

  const result = await runAgent({
    client,
    config,
    recorder,
    signal,
    sdkErrors,
    onUpdate: () => {
      pushUi.schedule()
      pushLibrary.schedule()
    },
    onToolStart: (id) => useLiveStore.setState((s) => ({ runningTools: [...s.runningTools, id] })),
    onToolEnd: (id) =>
      useLiveStore.setState((s) => ({ runningTools: s.runningTools.filter((x) => x !== id) })),
  })

  pushUi.flush()
  pushLibrary.flush()
  // Final snapshot must validate: exports and share links rely on it.
  const final = parseTrace(recorder.snapshot())
  publish(final)
  controller = null
  useLiveStore.setState({
    status: result.status,
    trace: final,
    partials: {},
    openStepIds: [],
    runningTools: [],
    error: result.error ?? null,
  })
}

export function stopRun(): void {
  controller?.abort()
}
