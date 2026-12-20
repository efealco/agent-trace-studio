import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  ChevronDown,
  ChevronsUpDown,
  GitCompareArrows,
  Minus,
} from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import { buildTimeline, type Timeline } from '@/core/playback/timeline'
import type { Step, Trace } from '@/core/trace/schema'
import { stepTitle } from '@/core/trace/utils'
import { allTraces, useTraceLibrary } from '@/core/traces/registry'
import { useStudioUrl } from '@/app/useStudioUrl'
import {
  EmptyState,
  IconButton,
  KindIcon,
  ScrollArea,
  Tabs,
  Toggle,
  formatClock,
  formatCost,
  formatDuration,
  formatNumber,
  formatPercent,
} from '@/design'
import { cn } from '@/lib/cn'
import { computeMetrics, cumulativeSeries, type TraceMetrics } from '@/features/analytics/metrics'
import { ChartCard, ChartLegend } from '@/features/analytics/charts/ChartCard'
import { LineChart } from '@/features/analytics/charts/LineChart'
import { delta, diffCounts, diffSteps, foldRows, type DiffRow, type DiffType } from './diff'
import { defaultCompareId } from './pick'

const PICK_KEY = 'ats:compare-with'
function readPicked(): string | null {
  try {
    return sessionStorage.getItem(PICK_KEY)
  } catch {
    return null
  }
}

const A_COLOR = 'var(--accent)'
const B_COLOR = 'var(--kind-subagent)'

export default function CompareView() {
  const timeline = usePlaybackStore((s) => s.timeline)
  const library = useTraceLibrary()
  const traces = useMemo(() => allTraces(library), [library])
  const [picked, setPickedState] = useState<string | null>(readPicked)
  const setPicked = (id: string) => {
    setPickedState(id)
    try {
      sessionStorage.setItem(PICK_KEY, id)
    } catch {
      /* storage unavailable: keep in memory */
    }
  }

  if (!timeline) {
    return (
      <EmptyState
        icon={<GitCompareArrows />}
        title="No trace loaded"
        description="Pick a trace from the sidebar, then choose a second run to compare it with."
      />
    )
  }
  const aId = timeline.trace.id
  const bId =
    picked && picked !== aId && traces.some((t) => t.id === picked)
      ? picked
      : defaultCompareId(aId, traces)
  const b = bId ? traces.find((t) => t.id === bId) : undefined
  if (!b) {
    return (
      <EmptyState
        icon={<GitCompareArrows />}
        title="Nothing to compare yet"
        description="Import a second trace to compare it with this run."
      />
    )
  }
  return (
    <Comparison
      a={timeline}
      b={b}
      traces={traces}
      onPick={setPicked}
      onSwapped={() => setPicked(aId)}
    />
  )
}

function Comparison({
  a,
  b,
  traces,
  onPick,
  onSwapped,
}: {
  a: Timeline
  b: Trace
  traces: Trace[]
  onPick: (id: string) => void
  onSwapped: () => void
}) {
  const { setTrace } = useStudioUrl()
  const bTimeline = useMemo(() => buildTimeline(b), [b])
  const ma = useMemo(() => computeMetrics(a), [a])
  const mb = useMemo(() => computeMetrics(bTimeline), [bTimeline])
  const rows = useMemo(() => diffSteps(a.steps, bTimeline.steps), [a, bTimeline])

  return (
    <ScrollArea className="h-full" data-testid="compare">
      <div className="@container mx-auto flex max-w-6xl flex-col gap-4 p-4 @3xl:p-5">
        <Pickers
          a={a.trace}
          b={b}
          traces={traces}
          onPick={onPick}
          onSwap={() => {
            onSwapped()
            setTrace(b.id)
          }}
        />
        <Deltas a={ma} b={mb} />
        <CostCurves a={a} b={bTimeline} />
        <Alignment rows={rows} aTitle={a.trace.title} bTitle={b.title} />
      </div>
    </ScrollArea>
  )
}

/* --------------------------------------------------------------- Pickers */

function RunChip({ letter, color }: { letter: string; color: string }) {
  return (
    <span
      className="flex size-6 shrink-0 items-center justify-center rounded-md font-mono text-xs font-bold text-white"
      style={{ background: color }}
      aria-hidden
    >
      {letter}
    </span>
  )
}

function Pickers({
  a,
  b,
  traces,
  onPick,
  onSwap,
}: {
  a: Trace
  b: Trace
  traces: Trace[]
  onPick: (id: string) => void
  onSwap: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="grid items-center gap-2 @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
    >
      <div className="flex min-w-0 items-center gap-2.5 rounded-xl glass px-3 py-2.5">
        <RunChip letter="A" color={A_COLOR} />
        <div className="min-w-0">
          <div className="text-[10.5px] font-medium tracking-wider text-subtle uppercase">
            Current run
          </div>
          <div className="truncate text-[13px] font-medium text-fg" data-testid="compare-a-title">
            {a.title}
          </div>
        </div>
      </div>
      <IconButton
        label="Swap runs"
        icon={<ArrowLeftRight />}
        variant="secondary"
        onClick={onSwap}
        className="justify-self-center"
      />
      <label className="relative flex min-w-0 items-center gap-2.5 rounded-xl glass px-3 py-2.5 focus-within:ring-2 focus-within:ring-ring">
        <RunChip letter="B" color={B_COLOR} />
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-medium tracking-wider text-subtle uppercase">
            Compare with
          </div>
          <div className="truncate pr-5 text-[13px] font-medium text-fg">{b.title}</div>
        </div>
        <ChevronDown
          className="pointer-events-none absolute right-3 size-4 text-subtle"
          aria-hidden
        />
        <select
          aria-label="Trace to compare with"
          value={b.id}
          onChange={(e) => onPick(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {traces
            .filter((t) => t.id !== a.id)
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
        </select>
      </label>
    </motion.div>
  )
}

/* ---------------------------------------------------------------- Deltas */

function DeltaCard({
  label,
  a,
  b,
  format,
  index,
}: {
  label: string
  a: number
  b: number
  format: (v: number) => string
  index: number
}) {
  const d = delta(a, b)
  const Icon = d.verdict === 'same' ? Minus : d.diff > 0 ? ArrowUpRight : ArrowDownRight
  const tone =
    d.verdict === 'same'
      ? 'text-muted bg-surface-2'
      : d.verdict === 'better'
        ? 'text-kind-tool_result bg-kind-tool_result/12'
        : 'text-kind-error bg-kind-error/12'
  const rel =
    d.ratio === null
      ? d.diff === 0
        ? '±0'
        : 'new'
      : `${d.ratio > 0 ? '+' : ''}${formatPercent(d.ratio)}`
  const verdictText =
    d.verdict === 'same' ? 'no change' : d.verdict === 'better' ? 'lower in B' : 'higher in B'
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] }}
      className="flex min-w-0 flex-col gap-2 rounded-xl glass px-3.5 py-3"
      data-testid={`delta-${label.toLowerCase().replace(/\s+/g, '-')}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-[10.5px] font-medium tracking-wider text-subtle uppercase">
          {label}
        </span>
        <span
          className={cn(
            'ml-auto inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums',
            tone,
          )}
          aria-label={`${rel}, ${verdictText}`}
        >
          <Icon className="size-3" aria-hidden />
          {rel}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[
          ['A', a, A_COLOR],
          ['B', b, B_COLOR],
        ].map(([k, v, c]) => (
          <div key={k as string} className="min-w-0">
            <div className="flex items-center gap-1 text-[10px] text-subtle">
              <span
                className="size-1.5 rounded-full"
                style={{ background: c as string }}
                aria-hidden
              />
              {k}
            </div>
            <div className="truncate font-mono text-[15px] font-semibold text-fg tabular-nums">
              {format(v as number)}
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

function Deltas({ a, b }: { a: TraceMetrics; b: TraceMetrics }) {
  const items: [string, number, number, (v: number) => string][] = [
    ['Cost', a.cost.total, b.cost.total, formatCost],
    ['Tokens', a.tokens, b.tokens, (v) => formatNumber(v, { compact: true })],
    ['Duration', a.wallMs, b.wallMs, formatDuration],
    ['Steps', a.steps, b.steps, (v) => formatNumber(v)],
    ['Tool calls', a.toolCalls, b.toolCalls, (v) => formatNumber(v)],
    [
      'Errors',
      a.failedToolResults + a.errorSteps,
      b.failedToolResults + b.errorSteps,
      (v) => formatNumber(v),
    ],
  ]
  return (
    <div
      className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @5xl:grid-cols-6"
      role="group"
      aria-label="Summary deltas, B relative to A"
    >
      {items.map(([label, va, vb, f], i) => (
        <DeltaCard key={label} label={label} a={va} b={vb} format={f} index={i} />
      ))}
    </div>
  )
}

/* ----------------------------------------------------------- Cost curves */

function CostCurves({ a, b }: { a: Timeline; b: Timeline }) {
  const [metric, setMetric] = useState<'cost' | 'tokens'>('cost')
  const pick =
    metric === 'cost'
      ? (c: Timeline['cumulative'][number]) => c.cost.total
      : (c: Timeline['cumulative'][number]) => c.tokens
  const sa = cumulativeSeries(a, pick)
  const sb = cumulativeSeries(b, pick)
  const format = metric === 'cost' ? formatCost : (v: number) => formatNumber(v, { compact: true })
  const xMax = Math.max(a.durationMs, b.durationMs)
  return (
    <ChartCard
      title={metric === 'cost' ? 'Cumulative cost' : 'Cumulative tokens'}
      subtitle="Both runs on the same clock; the purple line is A's playhead"
      index={2}
      testId="compare-curves"
      legend={
        <ChartLegend
          items={[
            {
              label: `A · ${a.trace.title}`,
              color: A_COLOR,
              dashed: false,
              value: format(sa.at(-1)?.v ?? 0),
            },
            {
              label: `B · ${b.trace.title}`,
              color: B_COLOR,
              dashed: true,
              value: format(sb.at(-1)?.v ?? 0),
            },
          ]}
        />
      }
      actions={
        <Tabs
          size="sm"
          label="Curve metric"
          value={metric}
          onChange={setMetric}
          items={[
            { id: 'cost', label: 'Cost' },
            { id: 'tokens', label: 'Tokens' },
          ]}
        />
      }
      table={{
        columns: ['Run', 'Time', metric === 'cost' ? 'Cost' : 'Tokens'],
        numeric: [1, 2],
        rows: [
          ...sa.map((p) => ['A', formatClock(p.t), format(p.v)]),
          ...sb.map((p) => ['B', formatClock(p.t), format(p.v)]),
        ],
      }}
    >
      <LineChart
        series={[
          { id: 'a', label: 'A', color: A_COLOR, points: sa },
          { id: 'b', label: 'B', color: B_COLOR, points: sb, dashed: true },
        ]}
        xMax={xMax}
        format={format}
        label={`Cumulative ${metric}: A reaches ${format(sa.at(-1)?.v ?? 0)} in ${formatDuration(a.durationMs)}, B reaches ${format(sb.at(-1)?.v ?? 0)} in ${formatDuration(b.durationMs)}`}
        height={220}
        playbackCursor
      />
    </ChartCard>
  )
}

/* ------------------------------------------------------------- Alignment */

const TYPE_META: Record<DiffType, { label: string; mark: string; className: string; dot: string }> =
  {
    same: { label: 'Same', mark: '=', className: 'text-subtle', dot: 'bg-subtle/60' },
    changed: {
      label: 'Changed',
      mark: '~',
      className: 'text-kind-tool_call',
      dot: 'bg-kind-tool_call',
    },
    removed: { label: 'Only in A', mark: '−', className: 'text-kind-error', dot: 'bg-kind-error' },
    added: {
      label: 'Only in B',
      mark: '+',
      className: 'text-kind-tool_result',
      dot: 'bg-kind-tool_result',
    },
  }

function Alignment({ rows, aTitle, bTitle }: { rows: DiffRow[]; aTitle: string; bTitle: string }) {
  const [onlyDiffs, setOnlyDiffs] = useState(false)
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set())
  const counts = useMemo(() => diffCounts(rows), [rows])
  const blocks = useMemo(
    () =>
      onlyDiffs
        ? rows.flatMap((row, index) =>
            row.type === 'same' ? [] : [{ kind: 'row' as const, row, index }],
          )
        : foldRows(rows, 2, expanded),
    [rows, onlyDiffs, expanded],
  )
  const matched = counts.same + counts.changed
  const similarity = rows.length ? matched / rows.length : 1

  return (
    <ChartCard
      title="Step alignment"
      subtitle={`Steps aligned by kind and tool name (LCS) · ${formatPercent(similarity)} aligned`}
      index={3}
      testId="compare-alignment"
      actions={
        <Toggle checked={onlyDiffs} onChange={setOnlyDiffs} label="Only differences" showLabel />
      }
    >
      <ul className="mb-3 flex flex-wrap gap-1.5" aria-label="Diff summary">
        {(Object.keys(TYPE_META) as DiffType[]).map((t) => (
          <li
            key={t}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-2 py-0.5 text-[11px] text-muted"
          >
            <span className={cn('size-1.5 rounded-full', TYPE_META[t].dot)} aria-hidden />
            {TYPE_META[t].label}
            <span className="font-mono text-fg tabular-nums">{counts[t]}</span>
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)] gap-x-1.5 border-b border-line pb-1.5 text-[10.5px] font-medium tracking-wider text-subtle uppercase">
        <span className="flex min-w-0 items-center gap-1.5">
          <RunDot color={A_COLOR} /> <span className="truncate">A · {aTitle}</span>
        </span>
        <span />
        <span className="flex min-w-0 items-center gap-1.5">
          <RunDot color={B_COLOR} /> <span className="truncate">B · {bTitle}</span>
        </span>
      </div>
      <ol className="mt-1.5 flex flex-col gap-1" aria-label="Aligned steps">
        <AnimatePresence initial={false}>
          {blocks.map((block) =>
            block.kind === 'collapsed' ? (
              <motion.li
                key={`c${block.start}`}
                layout="position"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => new Set(prev).add(block.start))}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-line py-1 text-[11px] text-subtle focus-ring hover:bg-surface-hover hover:text-fg"
                >
                  <ChevronsUpDown className="size-3" aria-hidden />
                  {block.count} unchanged steps
                </button>
              </motion.li>
            ) : (
              <motion.li
                key={`r${block.index}`}
                layout="position"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="grid grid-cols-[minmax(0,1fr)_24px_minmax(0,1fr)] items-stretch gap-x-1.5"
                data-diff={block.row.type}
              >
                <StepCell step={block.row.a} type={block.row.type} side="a" />
                <span
                  className={cn(
                    'flex items-center justify-center font-mono text-sm font-bold',
                    TYPE_META[block.row.type].className,
                  )}
                  title={TYPE_META[block.row.type].label}
                  aria-label={TYPE_META[block.row.type].label}
                >
                  {TYPE_META[block.row.type].mark}
                </span>
                <StepCell
                  step={block.row.b}
                  type={block.row.type}
                  side="b"
                  notes={block.row.changes}
                />
              </motion.li>
            ),
          )}
        </AnimatePresence>
      </ol>
      {blocks.length === 0 && (
        <p className="py-8 text-center text-sm text-muted">
          The two runs have identical step sequences.
        </p>
      )}
    </ChartCard>
  )
}

function RunDot({ color }: { color: string }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
}

function StepCell({
  step,
  type,
  side,
  notes,
}: {
  step?: Step
  type: DiffType
  side: 'a' | 'b'
  notes?: string[]
}) {
  const selectedId = usePlaybackStore((s) => s.selectedStepId)
  if (!step) {
    return (
      <div
        className="rounded-md border border-dashed border-line bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--line)_6px_7px)]"
        aria-hidden
      />
    )
  }
  const tint =
    type === 'removed'
      ? 'border-kind-error/30 bg-kind-error/8'
      : type === 'added'
        ? 'border-kind-tool_result/30 bg-kind-tool_result/8'
        : type === 'changed'
          ? 'border-kind-tool_call/30 bg-kind-tool_call/6'
          : 'border-line bg-surface-2/40'
  const content: ReactNode = (
    <>
      <KindIcon step={step} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className="truncate font-mono text-[12px] text-fg">{stepTitle(step)}</span>
          {step.durationMs > 0 && (
            <span className="ml-auto shrink-0 font-mono text-[10.5px] text-subtle tabular-nums">
              {formatDuration(step.durationMs)}
            </span>
          )}
        </span>
        {notes && notes.length > 0 && (
          <span className="mt-0.5 flex flex-wrap gap-1">
            {notes.map((n) => (
              <span
                key={n}
                className={cn(
                  'rounded px-1 text-[10px] font-medium',
                  n === 'now fails' || n.endsWith('slower')
                    ? 'bg-kind-error/12 text-kind-error'
                    : n === 'now succeeds' || n.endsWith('faster')
                      ? 'bg-kind-tool_result/12 text-kind-tool_result'
                      : 'bg-kind-tool_call/12 text-kind-tool_call',
                )}
              >
                {n}
              </span>
            ))}
          </span>
        )}
      </span>
    </>
  )
  const base = cn('flex min-w-0 items-start gap-2 rounded-md border px-2 py-1 text-left', tint)
  if (side === 'a') {
    return (
      <button
        type="button"
        onClick={() => usePlaybackStore.getState().selectStep(step.id)}
        aria-label={`Inspect A step: ${stepTitle(step)}`}
        className={cn(
          base,
          'cursor-pointer focus-ring transition-colors hover:border-line-strong hover:brightness-110',
          selectedId === step.id && 'ring-1 ring-accent',
        )}
      >
        {content}
      </button>
    )
  }
  return <div className={base}>{content}</div>
}
