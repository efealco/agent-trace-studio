/**
 * Source of the `run_js` sandbox worker.
 *
 * `sandboxMain` is serialized with `Function.prototype.toString()` and run in a
 * fresh, dedicated Web Worker (a Blob URL) for every tool call, so it must be
 * fully self-contained: no imports, no closures over module scope.
 *
 * Security model (defense in depth; the hard timeout lives on the main thread):
 *  - A worker has no DOM, no `window`, no `localStorage`/`sessionStorage` (the
 *    visitor's API key lives in the page's sessionStorage and is unreachable).
 *  - Every network or storage primitive is replaced by a throwing stub on the
 *    global object *and* on every prototype in its chain, non-configurable, so
 *    `delete self.fetch` or `WorkerGlobalScope.prototype.fetch` cannot restore
 *    it: fetch, XMLHttpRequest, WebSocket, WebTransport, EventSource,
 *    importScripts, Worker/SharedWorker, BroadcastChannel, indexedDB, caches,
 *    navigator.sendBeacon, RTCPeerConnection, Request/Response.
 *  - String-to-code is disabled after the user's code is compiled: `eval`, the
 *    Function / AsyncFunction / GeneratorFunction constructors and string
 *    arguments to setTimeout/setInterval all throw. Together with a static
 *    rejection of the `import` keyword this closes dynamic `import()`, which
 *    is syntax and cannot be patched.
 *  - The main thread terminates the worker after the time limit (an infinite
 *    loop cannot block the page) and spawns a brand-new worker for each call.
 */

export interface SandboxRequest {
  code: string
}

export type SandboxResponse =
  | { type: 'result'; ok: true; value: unknown; logs: string[] }
  | { type: 'result'; ok: false; error: string; logs: string[] }

/** Names of globals the sandbox removes. Exported for tests and docs. */
export const BLOCKED_GLOBALS = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'WebSocketStream',
  'WebTransport',
  'EventSource',
  'importScripts',
  'Worker',
  'SharedWorker',
  'BroadcastChannel',
  'indexedDB',
  'caches',
  'RTCPeerConnection',
  'Request',
  'Response',
  'FileReaderSync',
] as const

export function sandboxMain(
  scope: Record<string, unknown>,
  post: (message: unknown) => void,
  listen: (handler: (data: unknown) => void) => void,
  blocked: readonly string[],
): void {
  const MAX_LOGS = 200
  const MAX_LOG_CHARS = 4000
  const logs: string[] = []

  const describe = (v: unknown): string => {
    if (typeof v === 'string') return v
    try {
      const s = JSON.stringify(v, (_k, val: unknown) =>
        typeof val === 'bigint' ? `${val}n` : typeof val === 'function' ? '[Function]' : val,
      )
      return s === undefined ? String(v) : s
    } catch {
      return String(v)
    }
  }
  const log =
    (level: string) =>
    (...args: unknown[]) => {
      if (logs.length >= MAX_LOGS) return
      const line = args.map(describe).join(' ')
      logs.push((level === 'log' ? '' : `[${level}] `) + line.slice(0, MAX_LOG_CHARS))
    }
  const sandboxConsole = Object.freeze({
    log: log('log'),
    info: log('info'),
    warn: log('warn'),
    error: log('error'),
    debug: log('debug'),
  })

  // Capture the constructors we still need before disabling them.
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
    ...args: string[]
  ) => (...a: unknown[]) => Promise<unknown>

  const stub = (name: string) =>
    function blockedApi() {
      throw new Error(`${name} is disabled in the run_js sandbox (no network or storage access)`)
    }

  const lock = (obj: object, name: string, value: unknown) => {
    try {
      Object.defineProperty(obj, name, { value, writable: false, configurable: false })
    } catch {
      /* already non-configurable on this object: shadowed by the own property below */
    }
  }

  const lockdown = () => {
    for (const name of blocked) {
      let proto: object | null = Object.getPrototypeOf(scope) as object | null
      while (proto && proto !== Object.prototype) {
        if (Object.prototype.hasOwnProperty.call(proto, name)) lock(proto, name, stub(name))
        proto = Object.getPrototypeOf(proto) as object | null
      }
      lock(scope, name, stub(name))
    }
    const nav = scope.navigator as Record<string, unknown> | undefined
    if (nav) {
      for (const name of ['sendBeacon', 'serviceWorker', 'storage']) {
        let proto: object | null = nav
        while (proto && proto !== Object.prototype) {
          if (Object.prototype.hasOwnProperty.call(proto, name)) lock(proto, name, undefined)
          proto = Object.getPrototypeOf(proto) as object | null
        }
      }
    }
    // No more string-to-code.
    lock(scope, 'eval', stub('eval'))
    const ctorProtos = [
      Function.prototype,
      Object.getPrototypeOf(async function () {}),
      Object.getPrototypeOf(function* () {}),
      Object.getPrototypeOf(async function* () {}),
    ] as object[]
    for (const p of ctorProtos) lock(p, 'constructor', stub('Function constructor'))
    lock(scope, 'Function', stub('Function constructor'))
    for (const timer of ['setTimeout', 'setInterval'] as const) {
      const original = scope[timer] as (...a: unknown[]) => unknown
      if (typeof original !== 'function') continue
      lock(scope, timer, (handler: unknown, ...rest: unknown[]) => {
        if (typeof handler !== 'function') throw new Error(`${timer} needs a function`)
        return original.call(scope, handler, ...rest)
      })
    }
  }

  listen((data) => {
    const code = (data as { code?: unknown } | null)?.code
    if (typeof code !== 'string') {
      post({ type: 'result', ok: false, error: 'No code provided', logs })
      return
    }
    let fn: (...a: unknown[]) => Promise<unknown>
    try {
      fn = new AsyncFunction('console', '"use strict";\n' + code)
    } catch (e) {
      post({ type: 'result', ok: false, error: `SyntaxError: ${(e as Error).message}`, logs })
      return
    }
    lockdown()
    fn(sandboxConsole).then(
      (value) => {
        let safe: unknown
        try {
          safe =
            value === undefined
              ? null
              : typeof value === 'string'
                ? value
                : (JSON.parse(describe(value)) as unknown)
        } catch {
          safe = describe(value)
        }
        post({ type: 'result', ok: true, value: safe, logs })
      },
      (e: unknown) => {
        const err = e instanceof Error ? `${e.name}: ${e.message}` : describe(e)
        post({ type: 'result', ok: false, error: err, logs })
      },
    )
  })
}

/** Worker script for browsers: run `sandboxMain` against the worker global scope. */
export function browserWorkerSource(): string {
  return `"use strict";
(${sandboxMain.toString()})(
  self,
  (m) => postMessage(m),
  (h) => { self.onmessage = (e) => h(e.data) },
  ${JSON.stringify(BLOCKED_GLOBALS)}
);`
}
