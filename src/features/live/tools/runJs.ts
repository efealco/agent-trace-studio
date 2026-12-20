import { browserWorkerSource, type SandboxResponse } from './sandbox-worker'

/** Minimal worker surface so tests can plug in Node's worker_threads. */
export interface SandboxWorker {
  postMessage(message: unknown): void
  onMessage(handler: (data: unknown) => void): void
  onError(handler: (message: string) => void): void
  terminate(): void
}
export type SandboxWorkerFactory = () => SandboxWorker

export interface RunJsResult {
  ok: boolean
  value?: unknown
  error?: string
  logs: string[]
  durationMs: number
  timedOut?: boolean
}

export const RUN_JS_DEFAULT_TIMEOUT_MS = 2_000
export const RUN_JS_MAX_TIMEOUT_MS = 5_000

/**
 * Reject the `import` keyword up front: dynamic `import()` is syntax, so the
 * worker cannot patch it away. (A keyword cannot contain unicode escapes, so
 * this lexical check cannot be dodged with `\u0069mport`.)
 */
export function staticCheck(code: string): string | null {
  if (/\bimport\b/.test(code)) return '`import` is not available in the run_js sandbox'
  return null
}

let blobUrl: string | null = null

/** Browser factory: a fresh dedicated worker from a Blob URL. */
export const browserWorkerFactory: SandboxWorkerFactory = () => {
  blobUrl ??= URL.createObjectURL(new Blob([browserWorkerSource()], { type: 'text/javascript' }))
  const worker = new Worker(blobUrl, { name: 'ats-run-js-sandbox' })
  return {
    postMessage: (m) => worker.postMessage(m),
    onMessage: (h) => {
      worker.onmessage = (e: MessageEvent) => h(e.data)
    },
    onError: (h) => {
      worker.onerror = (e) => {
        e.preventDefault()
        h(e.message || 'Worker error')
      }
    },
    terminate: () => worker.terminate(),
  }
}

/**
 * Run untrusted JavaScript in a sandboxed worker with a hard timeout.
 * The worker is always terminated afterwards (or on abort).
 */
export function runJs(
  code: string,
  options: {
    timeoutMs?: number
    signal?: AbortSignal
    factory?: SandboxWorkerFactory
    now?: () => number
  } = {},
): Promise<RunJsResult> {
  const now = options.now ?? (() => performance.now())
  const timeoutMs = Math.min(
    Math.max(options.timeoutMs ?? RUN_JS_DEFAULT_TIMEOUT_MS, 50),
    RUN_JS_MAX_TIMEOUT_MS,
  )
  const started = now()
  const rejected = staticCheck(code)
  if (rejected) return Promise.resolve({ ok: false, error: rejected, logs: [], durationMs: 0 })

  return new Promise<RunJsResult>((resolve) => {
    let worker: SandboxWorker
    try {
      worker = (options.factory ?? browserWorkerFactory)()
    } catch (e) {
      resolve({
        ok: false,
        error: `Could not start sandbox: ${(e as Error).message}`,
        logs: [],
        durationMs: 0,
      })
      return
    }
    let settled = false
    const finish = (result: Omit<RunJsResult, 'durationMs'>) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      worker.terminate()
      resolve({ ...result, durationMs: Math.round(now() - started) })
    }
    const timer = setTimeout(
      () =>
        finish({
          ok: false,
          timedOut: true,
          error: `Timed out after ${timeoutMs} ms (the sandbox was terminated)`,
          logs: [],
        }),
      timeoutMs,
    )
    const onAbort = () => finish({ ok: false, error: 'Aborted', logs: [] })
    if (options.signal?.aborted) return onAbort()
    options.signal?.addEventListener('abort', onAbort, { once: true })

    worker.onMessage((data) => {
      const msg = data as SandboxResponse | null
      if (!msg || msg.type !== 'result') return
      const logs = Array.isArray(msg.logs) ? msg.logs.map(String) : []
      if (msg.ok) finish({ ok: true, value: msg.value, logs })
      else finish({ ok: false, error: String(msg.error), logs })
    })
    worker.onError((message) => finish({ ok: false, error: message, logs: [] }))
    worker.postMessage({ code })
  })
}
