import type { Timeline } from '@/core/playback/timeline'
import type { Step } from '@/core/trace/schema'
import { stepTitle } from '@/core/trace/utils'
import { getModelPrice } from '@/core/pricing'
import { formatCost, formatDuration, formatPercent } from '@/design'
import type { TraceMetrics } from './metrics'

export type InsightTone = 'good' | 'info' | 'warn' | 'bad'

export interface Insight {
  id: string
  tone: InsightTone
  /** Headline, e.g. "web_fetch accounts for 41% of wall time". */
  title: string
  detail?: string
  /** Step to jump to when the insight is clicked. */
  stepId?: string
  /** Higher shows first. */
  weight: number
}

const RATE_LIMIT = /rate[\s_-]?limit|\b429\b|overloaded|\b529\b/i

export interface RetryInfo {
  /** Tool calls that repeat a call to the same tool right after it failed. */
  retries: number
  /** Retries by tool name. */
  byTool: Map<string, number>
  /** API errors that look like rate limits / overload. */
  rateLimits: Step[]
  /** Model turns (any step) started after a rate-limit error by the same agent, before the next one. */
  retriesAfterRateLimit: number
  firstRetryId?: string
}

/** Detect retries: a tool call whose previous call of the same tool (same agent) failed. */
export function detectRetries(steps: readonly Step[]): RetryInfo {
  const resultByCall = new Map<string, Step>()
  for (const s of steps) {
    if (s.kind === 'tool_result') {
      if (s.parentId) resultByCall.set(s.parentId, s)
      if (s.tool?.callId) resultByCall.set(`cid:${s.tool.callId}`, s)
    }
  }
  const lastCall = new Map<string, Step>() // agent|tool -> last call
  const byTool = new Map<string, number>()
  let retries = 0
  let firstRetryId: string | undefined
  const rateLimits: Step[] = []
  let retriesAfterRateLimit = 0
  const pendingRateLimit = new Set<string>() // agents waiting to retry after a rate limit
  for (const s of steps) {
    if (s.kind === 'error' && RATE_LIMIT.test(s.content ?? '')) {
      rateLimits.push(s)
      pendingRateLimit.add(s.agent)
      continue
    }
    if (s.kind === 'error') continue
    if (pendingRateLimit.has(s.agent) && (s.usage || s.kind === 'tool_call')) {
      // The next model request of this agent after the rate limit is the retry.
      retriesAfterRateLimit++
      pendingRateLimit.delete(s.agent)
    }
    if (s.kind !== 'tool_call' || !s.tool) continue
    const key = `${s.agent}|${s.tool.name}`
    const prev = lastCall.get(key)
    if (prev) {
      const res =
        resultByCall.get(prev.id) ??
        (prev.tool?.callId ? resultByCall.get(`cid:${prev.tool.callId}`) : undefined)
      if (res?.tool?.isError) {
        retries++
        byTool.set(s.tool.name, (byTool.get(s.tool.name) ?? 0) + 1)
        firstRetryId ??= s.id
      }
    }
    lastCall.set(key, s)
  }
  return { retries, byTool, rateLimits, retriesAfterRateLimit, firstRetryId }
}

const plural = (n: number, word: string) =>
  `${n} ${n === 1 ? word : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`

/** Plain-language findings computed from the metrics. Sorted by importance. */
export function computeInsights(timeline: Timeline, m: TraceMetrics): Insight[] {
  const out: Insight[] = []
  const wall = m.wallMs || 1
  const { steps } = timeline

  // 1. Which tool dominates wall time.
  const topTool = m.tools[0]
  if (topTool && topTool.busyMs / wall >= 0.15) {
    const share = topTool.busyMs / wall
    const slowest = steps
      .filter((s) => s.kind === 'tool_result' && s.tool?.name === topTool.name)
      .sort((a, b) => b.durationMs - a.durationMs)[0]
    out.push({
      id: 'top-tool',
      tone: share >= 0.4 ? 'warn' : 'info',
      title: `${topTool.name} accounts for ${formatPercent(share)} of wall time`,
      detail: `${plural(topTool.calls, 'call')}, median ${formatDuration(topTool.stats.median)}, slowest ${formatDuration(topTool.stats.max)}.`,
      stepId: slowest?.id,
      weight: 60 + share * 40,
    })
  }

  // 2. Prompt caching.
  if (m.uncachedCost > 0 && m.cacheSaved > 0.00005) {
    out.push({
      id: 'cache',
      tone: 'good',
      title: `Prompt caching saved ${formatCost(m.cacheSaved)} (${formatPercent(m.cacheSavedRatio)})`,
      detail: `${formatPercent(m.cacheHitRate)} of input tokens were cache reads; without caching this run would cost ${formatCost(m.uncachedCost)}.`,
      weight: 70,
    })
  } else if (m.tokens > 0 && m.cacheHitRate < 0.2) {
    out.push({
      id: 'cache-low',
      tone: 'warn',
      title: `Low cache hit rate (${formatPercent(m.cacheHitRate)})`,
      detail: 'Put stable content (system prompt, tools) first and mark it with cache_control.',
      weight: 55,
    })
  }

  // 3. Retries and rate limits.
  const r = detectRetries(steps)
  if (r.rateLimits.length > 0) {
    out.push({
      id: 'rate-limit',
      tone: 'bad',
      title:
        r.retriesAfterRateLimit > 0
          ? `${plural(r.retriesAfterRateLimit, 'retry')} after ${r.rateLimits.length === 1 ? 'a rate limit' : `${r.rateLimits.length} rate limits`}`
          : `${plural(r.rateLimits.length, 'rate-limit error')}`,
      detail: 'Back off with jitter, or spread parallel requests over time.',
      stepId: r.rateLimits[0]!.id,
      weight: 85,
    })
  }
  if (r.retries > 0) {
    const tools = [...r.byTool.entries()].map(([t, n]) => (n > 1 ? `${t} ×${n}` : t)).join(', ')
    out.push({
      id: 'retries',
      tone: 'warn',
      title: `${plural(r.retries, 'retry')} after failed tool calls`,
      detail: `Retried: ${tools}.`,
      stepId: r.firstRetryId,
      weight: 80,
    })
  }

  // 4. Error rate.
  const errors = m.failedToolResults + m.errorSteps
  if (errors > 0) {
    const firstErr = steps.find((s) => s.kind === 'error' || s.tool?.isError)
    out.push({
      id: 'errors',
      tone: m.errorRate >= 0.2 ? 'bad' : 'warn',
      title: `${plural(errors, 'error')} (${formatPercent(m.errorRate)} of tool results and API calls)`,
      detail:
        m.failedToolResults > 0
          ? `${plural(m.failedToolResults, 'failed tool result')}${m.errorSteps ? `, ${plural(m.errorSteps, 'API error')}` : ''}.`
          : undefined,
      stepId: firstErr?.id,
      weight: 75,
    })
  } else if (m.toolResults > 0) {
    out.push({
      id: 'no-errors',
      tone: 'good',
      title: `All ${plural(m.toolResults, 'tool call')} succeeded`,
      weight: 20,
    })
  }

  // 5. Parallelism.
  const busy = m.agents.reduce((a, b) => a + b.busyMs, 0)
  if (m.agents.length > 1 && busy / wall > 1.15) {
    out.push({
      id: 'parallel',
      tone: 'good',
      title: `Parallel agents did ${(busy / wall).toFixed(1)}× more work than wall time`,
      detail: `${formatDuration(busy)} of agent activity packed into ${formatDuration(m.wallMs)}.`,
      weight: 65,
    })
  }

  // 6. Slowest step.
  const slowest = steps.reduce<Step | undefined>(
    (best, s) => (!best || s.durationMs > best.durationMs ? s : best),
    undefined,
  )
  if (slowest && slowest.durationMs / wall >= 0.2) {
    out.push({
      id: 'slowest',
      tone: 'info',
      title: `Slowest step: ${stepTitle(slowest)} took ${formatDuration(slowest.durationMs)}`,
      detail: `${formatPercent(slowest.durationMs / wall)} of the run, in ${slowest.agent}.`,
      stepId: slowest.id,
      weight: 50,
    })
  }

  // 7. Where the money went.
  if (m.agents.length > 1 && m.cost.total > 0) {
    const top = [...m.agents].sort((a, b) => b.cost - a.cost)[0]!
    out.push({
      id: 'cost-agent',
      tone: 'info',
      title: `${top.agent} drove ${formatPercent(top.cost / m.cost.total)} of the cost`,
      detail: `${formatCost(top.cost)} of ${formatCost(m.cost.total)} across ${plural(top.steps, 'step')}.`,
      weight: 45,
    })
  } else if (m.cost.total > 0) {
    const outShare = m.cost.output / m.cost.total
    out.push({
      id: 'cost-output',
      tone: 'info',
      title: `Output tokens are ${formatPercent(outShare)} of the cost`,
      detail: `${formatCost(m.cost.output)} output vs ${formatCost(m.cost.input + m.cost.cacheRead + m.cost.cacheWrite)} input-side (incl. cache).`,
      weight: 40,
    })
  }
  const cheapModel = m.models.find((x) => getModelPrice(x.model)?.label.includes('Haiku'))
  if (cheapModel && m.models.length > 1) {
    out.push({
      id: 'cheap-model',
      tone: 'good',
      title: `${getModelPrice(cheapModel.model)?.label ?? cheapModel.model} handled ${plural(cheapModel.steps, 'turn')} for ${formatCost(cheapModel.cost)}`,
      detail: 'Routing subagents to a smaller model kept the bill down.',
      weight: 35,
    })
  }

  // 8. Thinking share.
  if (m.thinkingMs / wall >= 0.2) {
    out.push({
      id: 'thinking',
      tone: 'info',
      title: `Thinking took ${formatPercent(m.thinkingMs / wall)} of wall time`,
      detail: `${formatDuration(m.thinkingMs)} of extended thinking.`,
      weight: 30,
    })
  }

  return out.sort((a, b) => b.weight - a.weight)
}
