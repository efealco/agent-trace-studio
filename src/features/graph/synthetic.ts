import type { Trace } from '@/core/trace/schema'
import { TraceBuilder } from '@/core/traces/builder'

/**
 * Synthetic multi-agent trace of roughly `targetSteps` steps: an orchestrator that
 * repeatedly fans out to parallel subagents doing tool loops. Used for layout
 * performance tests and stress-testing the graph view.
 */
export function syntheticTrace(targetSteps = 500, fanOut = 3): Trace {
  const o = new TraceBuilder('orchestrator', 'claude-opus-5-5')
  o.user('Stress test: fan out repeatedly to parallel workers.')
  let round = 0
  while (o.steps.length < targetSteps) {
    round++
    o.wait(300).turn(80, 200)
    o.thinking(`Round ${round}: plan ${fanOut} parallel workers.`, 400)
    const calls = Array.from({ length: fanOut }, (_, w) =>
      o.call('spawn_subagent', { agent: `worker-${w + 1}`, round }, 120),
    )
    const forkAt = o.t
    let joinAt = forkAt
    calls.forEach((call, w) => {
      const sub = o.fork(`worker-${w + 1}`, {
        model: 'claude-haiku-5-5',
        startMs: forkAt + w * 40,
      })
      const start = sub.subagentStart(`Round ${round} task`, { parentId: call.stepId })
      sub.setParent(start.id)
      const loops = 2 + ((round + w) % 3)
      for (let i = 0; i < loops; i++) {
        sub.wait(200).turn(120, 90)
        const c = sub.call(i % 2 ? 'grep' : 'read_file', { path: `src/file-${round}-${i}.ts` })
        sub.result(c, `ok ${i}`, 300 + ((i * 97) % 500), { isError: (round + i + w) % 17 === 0 })
      }
      sub.wait(150).turn(100, 160)
      sub.say(`Worker ${w + 1} done with round ${round}.`, 500)
      sub.subagentEnd(`worker-${w + 1} finished`)
      joinAt = Math.max(joinAt, sub.t)
    })
    o.t = joinAt + 100
    calls.forEach((call, w) => o.result(call, `worker-${w + 1} report`, 50))
    o.wait(200).turn(300, 260)
    o.say(`Merged round ${round}.`, 700)
  }
  return o.build({
    id: `synthetic-${targetSteps}`,
    title: `Synthetic ${targetSteps}-step run`,
    description: 'Generated stress-test trace.',
    createdAt: '2026-12-01T00:00:00.000Z',
    tags: ['synthetic'],
  })
}
