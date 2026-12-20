import { BLOCKED_GLOBALS, sandboxMain } from '../tools/sandbox-worker'
import type { SandboxWorkerFactory } from '../tools/runJs'

/**
 * Test helper: run the real sandbox source in a Node worker thread (a separate
 * isolate, like a Web Worker). Only usable from `@vitest-environment node` tests.
 */
interface NodeWorker {
  postMessage(m: unknown): void
  on(event: 'message' | 'error', h: (v: never) => void): void
  terminate(): Promise<number>
}

const source = `const { parentPort } = require('node:worker_threads');
(${sandboxMain.toString()})(globalThis, (m) => parentPort.postMessage(m), (h) => parentPort.on('message', h), ${JSON.stringify(BLOCKED_GLOBALS)});`

export const workerStats = { live: 0 }

export async function createNodeWorkerFactory(): Promise<SandboxWorkerFactory> {
  const { Worker } = (await import(/* @vite-ignore */ 'node:' + 'worker_threads')) as {
    Worker: new (src: string, opts: { eval: true }) => NodeWorker
  }
  return () => {
    const w = new Worker(source, { eval: true })
    workerStats.live++
    return {
      postMessage: (m) => w.postMessage(m),
      onMessage: (h) => w.on('message', h),
      onError: (h) => w.on('error', (e: Error) => h(e.message)),
      terminate: () => {
        workerStats.live--
        void w.terminate()
      },
    }
  }
}
