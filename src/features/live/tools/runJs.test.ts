// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createNodeWorkerFactory, workerStats } from '../test/nodeWorker'
import { runJs, staticCheck } from './runJs'

// The real sandbox source runs in a Node worker thread (a separate isolate, like a
// Web Worker): termination on timeout and the network lockdown are exercised for
// real. Node also has fetch / WebSocket globals for the lockdown to remove.
const nodeFactory = await createNodeWorkerFactory()
const run = (code: string, timeoutMs = 3000) => runJs(code, { factory: nodeFactory, timeoutMs })

describe('run_js sandbox', () => {
  it('returns values and captures console output', async () => {
    const r = await run(
      'console.log("hi", {a: 1}); const xs = [1, 2, 3]; return xs.map((x) => x * 2)',
    )
    expect(r).toMatchObject({ ok: true, value: [2, 4, 6], logs: ['hi {"a":1}'] })
  })

  it('supports await and returns strings verbatim', async () => {
    const r = await run('await new Promise((res) => setTimeout(res, 10)); return "123"')
    expect(r).toMatchObject({ ok: true, value: '123' })
  })

  it('kills an infinite loop at the hard timeout', async () => {
    const started = Date.now()
    const r = await run('while (true) {}', 300)
    expect(r.ok).toBe(false)
    expect(r.timedOut).toBe(true)
    expect(r.error).toMatch(/Timed out after 300 ms/)
    expect(Date.now() - started).toBeLessThan(2500)
  })

  it.each([
    ['fetch("https://example.com")'],
    ['new WebSocket("wss://example.com")'],
    ['globalThis.fetch("https://example.com")'],
    ['delete globalThis.fetch; return fetch("https://example.com")'],
    ['Object.getPrototypeOf(globalThis).fetch?.("https://example.com") ?? fetch("x")'],
  ])('blocks network access: %s', async (code) => {
    const r = await run(code)
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/disabled in the run_js sandbox|Cannot delete/)
  })

  it('cannot restore network globals by reassignment', async () => {
    const r = await run(
      'try { globalThis.fetch = () => "pwned" } catch {} return typeof fetch === "function" ? String(fetch).length > 0 && (() => { try { fetch("x"); return "reachable" } catch (e) { return e.message } })() : "gone"',
    )
    expect(r.ok).toBe(true)
    expect(String(r.value)).toContain('disabled')
  })

  it('disables string-to-code (eval, Function constructors, string timers)', async () => {
    for (const code of [
      'return eval("1 + 1")',
      'return Function("return 1")()',
      'return (() => {}).constructor("return 1")()',
      'return (async () => {}).constructor("return 1")()',
      'setTimeout("1 + 1", 0)',
    ]) {
      const r = await run(code)
      expect(r.ok, code).toBe(false)
    }
  })

  it('rejects import statically', async () => {
    expect(staticCheck('return import("https://x.test/a.js")')).toMatch(/import/)
    const r = await run('const m = await import("data:text/javascript,export default 1"); return m')
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/import/) })
  })

  it('reports syntax and runtime errors', async () => {
    expect((await run('return (')).error).toMatch(/SyntaxError/)
    expect((await run('throw new RangeError("nope")')).error).toBe('RangeError: nope')
  })

  it('terminates the worker after every run and on abort', async () => {
    const controller = new AbortController()
    const p = runJs('while (true) {}', { factory: nodeFactory, signal: controller.signal })
    setTimeout(() => controller.abort(), 50)
    expect(await p).toMatchObject({ ok: false, error: 'Aborted' })
    expect(workerStats.live).toBe(0)
  })
})
