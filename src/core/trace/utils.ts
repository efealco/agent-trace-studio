import type { Step, Trace, Usage } from './schema'

export const EMPTY_USAGE: Readonly<Usage> = Object.freeze({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
})

export function addUsage(a: Usage, b: Partial<Usage> | undefined): Usage {
  if (!b) return { ...a }
  return {
    inputTokens: a.inputTokens + (b.inputTokens ?? 0),
    outputTokens: a.outputTokens + (b.outputTokens ?? 0),
    cacheReadTokens: a.cacheReadTokens + (b.cacheReadTokens ?? 0),
    cacheWriteTokens: a.cacheWriteTokens + (b.cacheWriteTokens ?? 0),
  }
}

export function totalTokens(u: Usage): number {
  return u.inputTokens + u.outputTokens + u.cacheReadTokens + u.cacheWriteTokens
}

export function stepEndMs(step: Step): number {
  return step.startMs + step.durationMs
}

/** Stable chronological order: by start time, then original index. */
export function sortSteps(steps: readonly Step[]): Step[] {
  return steps
    .map((step, index) => ({ step, index }))
    .sort((a, b) => a.step.startMs - b.step.startMs || a.index - b.index)
    .map(({ step }) => step)
}

export function traceDurationMs(trace: Pick<Trace, 'steps'>): number {
  return trace.steps.reduce((max, s) => Math.max(max, stepEndMs(s)), 0)
}

export function listAgents(trace: Pick<Trace, 'steps'>): string[] {
  return [...new Set(trace.steps.map((s) => s.agent))]
}

/** Map of tool call step id -> matching tool result step (by `tool.callId`). */
export function pairToolSteps(steps: readonly Step[]): Map<string, Step> {
  const byCallId = new Map<string, Step>()
  for (const s of steps) {
    if (s.kind === 'tool_result' && s.tool?.callId) byCallId.set(s.tool.callId, s)
  }
  const pairs = new Map<string, Step>()
  for (const s of steps) {
    if (s.kind === 'tool_call' && s.tool?.callId) {
      const result = byCallId.get(s.tool.callId)
      if (result) pairs.set(s.id, result)
    }
  }
  return pairs
}

/** Children of each step id (via parentId), in original order. */
export function buildChildrenIndex(steps: readonly Step[]): Map<string, Step[]> {
  const index = new Map<string, Step[]>()
  for (const s of steps) {
    if (!s.parentId) continue
    const list = index.get(s.parentId) ?? []
    list.push(s)
    index.set(s.parentId, list)
  }
  return index
}

/** One-line human summary of a step, used in lists, tooltips and the palette. */
export function stepSummary(step: Step, max = 120): string {
  let text: string
  if (step.kind === 'tool_call' && step.tool) {
    text = `${step.tool.name}(${step.tool.input === undefined ? '' : JSON.stringify(step.tool.input)})`
  } else if (step.kind === 'tool_result' && step.tool) {
    const out = step.tool.output
    text = typeof out === 'string' ? out : JSON.stringify(out ?? null)
  } else {
    text = step.content ?? ''
  }
  if (step.kind !== 'tool_call' && step.kind !== 'tool_result') text = stripMarkdown(text)
  text = text.replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Short title for a step: tool name for tool steps, kind label otherwise. */
export function stepTitle(step: Step): string {
  switch (step.kind) {
    case 'tool_call':
      return step.tool?.name ?? 'tool'
    case 'tool_result':
      return `${step.tool?.name ?? 'tool'} ${step.tool?.isError ? 'failed' : 'result'}`
    case 'user':
      return 'User'
    case 'assistant':
      return 'Assistant'
    case 'thinking':
      return 'Thinking'
    case 'error':
      return 'Error'
    case 'subagent_start':
      return `Spawned ${step.agent}`
    case 'subagent_end':
      return `${step.agent} finished`
  }
}

/** Nesting depth: number of `subagent_start` ancestors (via parentId). */
export function stepDepths(steps: readonly Step[]): Map<string, number> {
  const byId = new Map(steps.map((s) => [s.id, s]))
  const depths = new Map<string, number>()
  const depthOf = (s: Step, guard = 0): number => {
    const cached = depths.get(s.id)
    if (cached !== undefined) return cached
    let d = 0
    const parent = s.parentId ? byId.get(s.parentId) : undefined
    if (parent && guard < 64) {
      d = depthOf(parent, guard + 1) + (parent.kind === 'subagent_start' ? 1 : 0)
    }
    depths.set(s.id, d)
    return d
  }
  steps.forEach((s) => depthOf(s))
  return depths
}

/** Remove the most common markdown syntax for plain-text previews. */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*\|?[-:| ]+\|[-:| ]*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[\s(])[*_](\S.*?)[*_](?=[\s).,!?:;]|$)/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
}
