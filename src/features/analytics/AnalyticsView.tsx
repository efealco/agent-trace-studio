import { useMemo, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  AlertTriangle,
  ArrowUpRight,
  ChartNoAxesCombined,
  CheckCircle2,
  Info,
  OctagonX,
  Sparkles,
} from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import type { Timeline } from '@/core/playback/timeline'
import { stepTitle } from '@/core/trace/utils'
import {
  EmptyState,
  KindIcon,
  ScrollArea,
  Tabs,
  agentColor,
  formatClock,
  formatCost,
  formatDuration,
  formatNumber,
  formatPercent,
} from '@/design'
import { cn } from '@/lib/cn'
import { computeInsights, type Insight, type InsightTone } from './insights'
import { computeMetrics, cumulativeSeries, logBins, topSteps, type TraceMetrics } from './metrics'
import { ChartCard, ChartLegend } from './charts/ChartCard'
import { LineChart } from './charts/LineChart'
import { StackedBars } from './charts/StackedBars'
import { BoxPlot, Histogram } from './charts/Distribution'
import { formatMsShort } from './scales'
import { TOKEN_SEGMENTS } from './tokens'

const compactTokens = (n: number) => formatNumber(n, { compact: true })

export default function AnalyticsView() {
  const timeline = usePlaybackStore((s) => s.timeline)
  if (!timeline || timeline.steps.length === 0) {
    return (
      <EmptyState
        icon={<ChartNoAxesCombined />}
        title="No trace loaded"
        description="Pick a trace from the sidebar to see where the time and money went."
      />
    )
  }
  return <Dashboard key={timeline.trace.id} timeline={timeline} />
}

function Dashboard({ timeline }: { timeline: Timeline }) {
  const metrics = useMemo(() => computeMetrics(timeline), [timeline])
  const insights = useMemo(() => computeInsights(timeline, metrics), [timeline, metrics])

  return (
    <ScrollArea className="h-full" data-testid="analytics">
      <div className="@container mx-auto flex max-w-6xl flex-col gap-4 p-4 @3xl:p-5">
        <KpiRow m={metrics} />
        <div className="grid gap-4 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <InsightsCard insights={insights} />
          <CumulativeCard timeline={timeline} />
        </div>
        <div className="grid gap-4 @4xl:grid-cols-2">
          <AgentTokensCard m={metrics} />
          <LatencyCard m={metrics} />
        </div>
        <div className="grid gap-4 @4xl:grid-cols-2">
          <TopStepsCard timeline={timeline} by="duration" index={6} />
          <TopStepsCard timeline={timeline} by="cost" index={7} />
        </div>
      </div>
    </ScrollArea>
  )
}

/* ------------------------------------------------------------------ KPIs */

function Kpi({
  label,
  value,
  hint,
  children,
  tone,
  index,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  children?: ReactNode
  tone?: 'good' | 'bad'
  index: number
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] }}
      className="flex min-w-0 flex-col gap-1 rounded-xl glass px-3.5 py-3"
    >
      <span className="text-[10.5px] font-medium tracking-wider text-subtle uppercase">
        {label}
      </span>
      <span
        className={cn(
          'truncate font-mono text-xl font-semibold tracking-tight text-fg tabular-nums',
          tone === 'bad' && 'text-kind-error',
          tone === 'good' && 'text-kind-tool_result',
        )}
      >
        {value}
      </span>
      {children}
      {hint && <span className="line-clamp-2 text-[11px] leading-snug text-subtle">{hint}</span>}
    </motion.div>
  )
}

function Meter({ ratio, color, label }: { ratio: number; color: string; label: string }) {
  const reduceMotion = useReducedMotion()
  return (
    <div
      className="h-1.5 overflow-hidden rounded-full bg-surface-2"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(1, ratio) * 100)}
    >
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={reduceMotion ? false : { width: 0 }}
        animate={{ width: `${Math.min(1, Math.max(0, ratio)) * 100}%` }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  )
}

function KpiRow({ m }: { m: TraceMetrics }) {
  const errors = m.failedToolResults + m.errorSteps
  return (
    <div
      className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @5xl:grid-cols-6"
      role="group"
      aria-label="Key metrics"
      data-testid="analytics-kpis"
    >
      <Kpi
        index={0}
        label="Total cost"
        value={formatCost(m.cost.total)}
        hint={`out ${formatCost(m.cost.output)} · in ${formatCost(m.cost.input + m.cost.cacheRead + m.cost.cacheWrite)}`}
      />
      <Kpi
        index={1}
        label="Tokens"
        value={compactTokens(m.tokens)}
        hint={`${compactTokens(m.usage.inputTokens)} in · ${compactTokens(m.usage.outputTokens)} out · ${compactTokens(m.usage.cacheReadTokens)} cached`}
      >
        <div className="flex h-1.5 gap-[2px] overflow-hidden rounded-full" aria-hidden>
          {TOKEN_SEGMENTS.map((s) => (
            <div
              key={s.key}
              style={{ flexGrow: m.usage[s.key], background: s.color }}
              className="rounded-full"
            />
          ))}
        </div>
      </Kpi>
      <Kpi
        index={2}
        label="Cache hit rate"
        value={formatPercent(m.cacheHitRate)}
        hint={
          m.cacheSaved > 0
            ? `saved ${formatCost(m.cacheSaved)} (${formatPercent(m.cacheSavedRatio)})`
            : 'no savings'
        }
        tone={m.cacheHitRate >= 0.5 ? 'good' : undefined}
      >
        <Meter ratio={m.cacheHitRate} color="var(--kind-tool_result)" label="Cache hit rate" />
      </Kpi>
      <Kpi
        index={3}
        label="Wall time"
        value={formatDuration(m.wallMs)}
        hint={`tools ${formatDuration(m.toolTimeMs)} summed · ${formatPercent(m.toolBusyMs / (m.wallMs || 1))} busy`}
      >
        <Meter
          ratio={m.toolBusyMs / (m.wallMs || 1)}
          color="var(--kind-tool_call)"
          label="Share of wall time with a tool running"
        />
      </Kpi>
      <Kpi
        index={4}
        label="Error rate"
        value={formatPercent(m.errorRate)}
        hint={
          errors
            ? `${m.failedToolResults} failed tool${m.failedToolResults === 1 ? '' : 's'} · ${m.errorSteps} API error${m.errorSteps === 1 ? '' : 's'}`
            : 'no errors'
        }
        tone={errors ? 'bad' : 'good'}
      />
      <Kpi
        index={5}
        label="Steps"
        value={formatNumber(m.steps)}
        hint={`${m.toolCalls} tool calls · ${m.agents.length} agent${m.agents.length === 1 ? '' : 's'}`}
      />
    </div>
  )
}

/* -------------------------------------------------------------- Insights */

const TONE: Record<InsightTone, { icon: typeof Info; className: string; label: string }> = {
  good: {
    icon: CheckCircle2,
    className: 'text-kind-tool_result bg-kind-tool_result/12',
    label: 'Good',
  },
  info: { icon: Info, className: 'text-kind-user bg-kind-user/12', label: 'Info' },
  warn: {
    icon: AlertTriangle,
    className: 'text-kind-tool_call bg-kind-tool_call/12',
    label: 'Warning',
  },
  bad: { icon: OctagonX, className: 'text-kind-error bg-kind-error/12', label: 'Problem' },
}

function InsightsCard({ insights }: { insights: Insight[] }) {
  const selectStep = usePlaybackStore((s) => s.selectStep)
  return (
    <ChartCard
      title="Insights"
      subtitle="Computed from this trace"
      index={1}
      actions={<Sparkles className="size-3.5 text-accent" aria-hidden />}
      testId="analytics-insights"
    >
      <ul className="flex flex-col gap-1.5">
        {insights.slice(0, 6).map((ins, i) => {
          const tone = TONE[ins.tone]
          const Icon = tone.icon
          const body = (
            <>
              <span
                className={cn(
                  'mt-px flex size-6 shrink-0 items-center justify-center rounded-md',
                  tone.className,
                )}
              >
                <Icon className="size-3.5" aria-label={tone.label} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] leading-snug font-medium text-fg">
                  {ins.title}
                </span>
                {ins.detail && (
                  <span className="mt-0.5 block text-xs leading-snug text-muted">{ins.detail}</span>
                )}
              </span>
              {ins.stepId && (
                <ArrowUpRight
                  className="mt-0.5 size-3.5 shrink-0 text-subtle transition-colors group-hover:text-fg"
                  aria-hidden
                />
              )}
            </>
          )
          return (
            <motion.li
              key={ins.id}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, delay: 0.1 + i * 0.05, ease: [0.16, 1, 0.3, 1] }}
            >
              {ins.stepId ? (
                <button
                  type="button"
                  onClick={() => selectStep(ins.stepId!)}
                  className="group flex w-full cursor-pointer items-start gap-2.5 rounded-lg p-2 text-left focus-ring transition-colors hover:bg-surface-hover"
                >
                  {body}
                </button>
              ) : (
                <div className="flex items-start gap-2.5 p-2">{body}</div>
              )}
            </motion.li>
          )
        })}
      </ul>
    </ChartCard>
  )
}

/* ------------------------------------------------------------ Cumulative */

function CumulativeCard({ timeline }: { timeline: Timeline }) {
  const [metric, setMetric] = useState<'cost' | 'tokens'>('cost')
  const cost = useMemo(() => cumulativeSeries(timeline, (c) => c.cost.total), [timeline])
  const tokens = useMemo(() => cumulativeSeries(timeline, (c) => c.tokens), [timeline])
  const series =
    metric === 'cost'
      ? { id: 'cost', label: 'Cost', color: 'var(--accent)', points: cost }
      : { id: 'tokens', label: 'Tokens', color: 'var(--kind-user)', points: tokens }
  const format = metric === 'cost' ? formatCost : compactTokens
  return (
    <ChartCard
      title={metric === 'cost' ? 'Cumulative cost' : 'Cumulative tokens'}
      subtitle="Running total over the run; the purple line is the playhead"
      index={2}
      testId="analytics-cumulative"
      actions={
        <Tabs
          size="sm"
          label="Cumulative metric"
          value={metric}
          onChange={setMetric}
          items={[
            { id: 'cost', label: 'Cost' },
            { id: 'tokens', label: 'Tokens' },
          ]}
        />
      }
      table={{
        columns: ['Time', metric === 'cost' ? 'Cost' : 'Tokens'],
        numeric: [0, 1],
        rows: series.points.map((p) => [formatClock(p.t), format(p.v)]),
      }}
    >
      <LineChart
        series={[series]}
        xMax={timeline.durationMs}
        format={format}
        label={`${series.label} over time, reaching ${format(series.points[series.points.length - 1]?.v ?? 0)} after ${formatDuration(timeline.durationMs)}`}
        height={220}
        playbackCursor
        fill
      />
    </ChartCard>
  )
}

/* -------------------------------------------------------- Agents & tokens */

function AgentTokensCard({ m }: { m: TraceMetrics }) {
  const rows = m.agents.map((a, i) => ({
    id: a.agent,
    label: a.agent,
    sublabel: `${a.steps} steps · ${formatCost(a.cost)}`,
    dot: agentColor(i),
    values: { ...a.usage } as Record<string, number>,
  }))
  return (
    <ChartCard
      title="Tokens by agent"
      subtitle="Input, output and prompt-cache tokens per agent, with step counts"
      index={3}
      testId="analytics-agents"
      legend={
        <ChartLegend items={TOKEN_SEGMENTS.map((s) => ({ label: s.label, color: s.color }))} />
      }
      table={{
        columns: ['Agent', 'Steps', 'Input', 'Output', 'Cache read', 'Cache write', 'Cost'],
        numeric: [1, 2, 3, 4, 5, 6],
        rows: m.agents.map((a) => [
          a.agent,
          a.steps,
          formatNumber(a.usage.inputTokens),
          formatNumber(a.usage.outputTokens),
          formatNumber(a.usage.cacheReadTokens),
          formatNumber(a.usage.cacheWriteTokens),
          formatCost(a.cost),
        ]),
      }}
    >
      <div className="pt-2">
        <StackedBars
          rows={rows}
          segments={[...TOKEN_SEGMENTS]}
          format={compactTokens}
          label={`Token breakdown for ${rows.length} agents`}
        />
      </div>
    </ChartCard>
  )
}

/* --------------------------------------------------------------- Latency */

function LatencyCard({ m }: { m: TraceMetrics }) {
  const [mode, setMode] = useState<'tool' | 'histogram'>('tool')
  const latencies = useMemo(() => m.tools.flatMap((t) => t.latencies), [m.tools])
  const bins = useMemo(() => logBins(latencies), [latencies])
  if (latencies.length === 0) {
    return (
      <ChartCard title="Tool latency" index={4}>
        <p className="py-10 text-center text-sm text-muted">This trace has no tool calls.</p>
      </ChartCard>
    )
  }
  return (
    <ChartCard
      title="Tool latency"
      subtitle={`${latencies.length} tool results · log scale`}
      index={4}
      testId="analytics-latency"
      actions={
        <Tabs
          size="sm"
          label="Latency chart"
          value={mode}
          onChange={setMode}
          items={[
            { id: 'tool', label: 'By tool' },
            { id: 'histogram', label: 'Histogram' },
          ]}
        />
      }
      table={{
        columns: ['Tool', 'Calls', 'Failed', 'Median', 'p75', 'Max'],
        numeric: [1, 2, 3, 4, 5],
        rows: m.tools.map((t) => [
          t.name,
          t.latencies.length,
          t.errors,
          formatDuration(t.stats.median),
          formatDuration(t.stats.q3),
          formatDuration(t.stats.max),
        ]),
      }}
    >
      <div className="pt-2">
        {mode === 'tool' ? (
          <BoxPlot tools={m.tools} label={`Latency distribution for ${m.tools.length} tools`} />
        ) : (
          <Histogram
            bins={bins}
            label={`Histogram of ${latencies.length} tool latencies from ${formatMsShort(bins[0]?.x0 ?? 0)} to ${formatMsShort(bins[bins.length - 1]?.x1 ?? 0)}`}
            height={Math.max(150, m.tools.length * 30 + 20)}
          />
        )}
      </div>
    </ChartCard>
  )
}

/* ------------------------------------------------------------- Top steps */

function TopStepsCard({
  timeline,
  by,
  index,
}: {
  timeline: Timeline
  by: 'duration' | 'cost'
  index: number
}) {
  const reduceMotion = useReducedMotion()
  const ranked = useMemo(() => topSteps(timeline, by, 6), [timeline, by])
  const selectedId = usePlaybackStore((s) => s.selectedStepId)
  const selectStep = usePlaybackStore((s) => s.selectStep)
  const max = ranked[0]?.value ?? 1
  const format = by === 'duration' ? formatDuration : formatCost
  const color = by === 'duration' ? 'var(--kind-tool_call)' : 'var(--accent)'
  return (
    <ChartCard
      title={by === 'duration' ? 'Slowest steps' : 'Most expensive steps'}
      subtitle="Click a step to inspect it"
      index={index}
      testId={by === 'duration' ? 'analytics-slowest' : 'analytics-expensive'}
    >
      <ol
        className="flex flex-col gap-0.5"
        aria-label={by === 'duration' ? 'Slowest steps' : 'Most expensive steps'}
      >
        {ranked.map(({ step, value }) => (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => selectStep(step.id)}
              aria-current={selectedId === step.id ? 'true' : undefined}
              className={cn(
                'grid w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg px-2 py-1.5 text-left focus-ring transition-colors hover:bg-surface-hover',
                selectedId === step.id && 'bg-surface-hover ring-1 ring-line-strong',
              )}
            >
              <KindIcon step={step} size="sm" />
              <span className="min-w-0">
                <span className="flex items-baseline gap-2">
                  <span className="truncate font-mono text-[12.5px] text-fg">
                    {stepTitle(step)}
                  </span>
                  <span className="truncate text-[11px] text-subtle">
                    {step.agent} · {formatClock(step.startMs)}
                  </span>
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
                  <motion.span
                    className="block h-full rounded-full"
                    style={{ background: color }}
                    initial={reduceMotion ? false : { width: 0 }}
                    animate={{ width: `${(value / max) * 100}%` }}
                    transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                  />
                </span>
              </span>
              <span className="font-mono text-xs text-fg tabular-nums">{format(value)}</span>
            </button>
          </li>
        ))}
      </ol>
    </ChartCard>
  )
}
