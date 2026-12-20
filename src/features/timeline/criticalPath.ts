import type { Step } from '@/core/trace/schema'
import { sortSteps, stepEndMs } from '@/core/trace/utils'

/**
 * Dependency analysis for the timeline.
 *
 * A step depends on:
 *  - the step before it in the same agent (the latest one that finished by the time it started;
 *    agents are sequential loops, parallel tool calls overlap but still gate what follows),
 *  - its tool call, for a tool result (`parentId` / `tool.callId`),
 *  - the spawning tool call, for a `subagent_start`,
 *  - the last step of every subagent spawned by its call, for the result of a spawn call
 *    (the orchestrator waits for the subagent to finish).
 *
 * The critical path is the chain of dependencies that determined when the run finished: walk
 * back from the step that ends last, always following the dependency that finished latest
 * (the one that actually gated the step). Speeding up a step off this path does not shorten the
 * run.
 */
export interface DependencyGraph {
  /** Dependencies of each step id (step ids it waited for). */
  deps: Map<string, string[]>
}

const EPS = 1

export function buildDependencies(input: readonly Step[]): DependencyGraph {
  const steps = sortSteps(input)
  const byId = new Map(steps.map((s) => [s.id, s]))
  const callByCallId = new Map<string, Step>()
  for (const s of steps)
    if (s.kind === 'tool_call' && s.tool?.callId) callByCallId.set(s.tool.callId, s)

  // Last step of each subagent, keyed by the subagent_start id.
  const subagentEndByStart = new Map<string, Step>()
  const spawnedBy = new Map<string, string[]>() // tool call id -> subagent_start ids
  const nearestStart = (s: Step): string | undefined => {
    let cur = s.parentId ? byId.get(s.parentId) : undefined
    for (let guard = 0; cur && guard < 64; guard++) {
      if (cur.kind === 'subagent_start') return cur.id
      cur = cur.parentId ? byId.get(cur.parentId) : undefined
    }
    return undefined
  }
  for (const s of steps) {
    if (s.kind === 'subagent_start' && s.parentId) {
      const list = spawnedBy.get(s.parentId) ?? []
      list.push(s.id)
      spawnedBy.set(s.parentId, list)
    }
    const start = s.kind === 'subagent_start' ? undefined : nearestStart(s)
    if (start) {
      const prev = subagentEndByStart.get(start)
      if (!prev || stepEndMs(s) >= stepEndMs(prev)) subagentEndByStart.set(start, s)
    }
  }

  const deps = new Map<string, string[]>()
  const byAgent = new Map<string, Step[]>()
  for (const s of steps) {
    const d = new Set<string>()
    // Previous step of the same agent that had finished when this one started.
    const prior = byAgent.get(s.agent) ?? []
    let best: Step | undefined
    for (let i = prior.length - 1; i >= 0; i--) {
      const p = prior[i]!
      if (stepEndMs(p) <= s.startMs + EPS && (!best || stepEndMs(p) > stepEndMs(best))) best = p
      // Agent steps are mostly sequential: stop once we are far behind the best candidate.
      if (best && p.startMs + p.durationMs < stepEndMs(best) - 60_000) break
    }
    if (!best && prior.length) best = prior[prior.length - 1]
    if (best) d.add(best.id)

    if (s.kind === 'tool_result') {
      const call =
        (s.tool?.callId ? callByCallId.get(s.tool.callId) : undefined) ??
        (s.parentId ? byId.get(s.parentId) : undefined)
      if (call && call.id !== s.id) {
        d.add(call.id)
        for (const startId of spawnedBy.get(call.id) ?? []) {
          const end = subagentEndByStart.get(startId)
          if (end) d.add(end.id)
        }
      }
    }
    if (s.kind === 'subagent_start' && s.parentId && byId.has(s.parentId)) d.add(s.parentId)
    // A subagent's first step waits for its start marker.
    if (!best && s.parentId && byId.get(s.parentId)?.kind === 'subagent_start') d.add(s.parentId)

    d.delete(s.id)
    // Never depend on something that starts later (keeps the graph acyclic).
    deps.set(
      s.id,
      [...d].filter((id) => {
        const dep = byId.get(id)
        return dep !== undefined && dep.startMs <= s.startMs
      }),
    )
    prior.push(s)
    byAgent.set(s.agent, prior)
  }
  return { deps }
}

export interface CriticalPath {
  /** Step ids on the path, in chronological order. */
  ids: string[]
  /** Fast membership test. */
  set: Set<string>
  /** Sum of step durations on the path (active time). */
  activeMs: number
  /** End of the run. */
  wallMs: number
  /** Edges along the path (dependency -> dependent). */
  edges: [string, string][]
}

export function criticalPath(
  input: readonly Step[],
  graph = buildDependencies(input),
): CriticalPath {
  const empty: CriticalPath = { ids: [], set: new Set(), activeMs: 0, wallMs: 0, edges: [] }
  if (input.length === 0) return empty
  const byId = new Map(input.map((s) => [s.id, s]))
  // Last step to finish (latest start wins ties so instantaneous end markers are included).
  let last = input[0]!
  for (const s of input) {
    const e = stepEndMs(s)
    const le = stepEndMs(last)
    if (e > le || (e === le && s.startMs >= last.startMs)) last = s
  }
  const ids: string[] = []
  const edges: [string, string][] = []
  const seen = new Set<string>()
  let cur: Step | undefined = last
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id)
    ids.push(cur.id)
    let gate: Step | undefined
    for (const id of graph.deps.get(cur.id) ?? []) {
      const d = byId.get(id)
      if (!d || seen.has(d.id)) continue
      if (
        !gate ||
        stepEndMs(d) > stepEndMs(gate) ||
        (stepEndMs(d) === stepEndMs(gate) && d.startMs > gate.startMs)
      )
        gate = d
    }
    if (gate) edges.push([gate.id, cur.id])
    cur = gate
  }
  ids.reverse()
  edges.reverse()
  const activeMs = ids.reduce((sum, id) => sum + (byId.get(id)?.durationMs ?? 0), 0)
  return { ids, set: new Set(ids), activeMs, wallMs: stepEndMs(last), edges }
}
