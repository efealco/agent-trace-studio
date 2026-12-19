import { memo, useMemo } from 'react'
import { motion } from 'motion/react'
import { FlaskConical, Trash2, Upload } from 'lucide-react'
import type { Trace } from '@/core/trace/schema'
import { useTraceLibrary } from '@/core/traces/registry'
import { buildTimeline, finalTotals } from '@/core/playback/timeline'
import {
  Button,
  IconButton,
  ScrollArea,
  STEP_KIND_META,
  formatCost,
  formatDuration,
} from '@/design'
import { cn } from '@/lib/cn'
import { useUiStore } from '../store'

export function Sidebar({
  traceId,
  onSelectTrace,
}: {
  traceId: string
  onSelectTrace: (id: string) => void
}) {
  const samples = useTraceLibrary((s) => s.samples)
  const imported = useTraceLibrary((s) => s.imported)
  const removeTrace = useTraceLibrary((s) => s.removeTrace)
  const setImportOpen = useUiStore((s) => s.setImportOpen)

  return (
    <nav aria-label="Traces" className="flex h-full min-h-0 flex-col">
      <ScrollArea className="flex-1 px-2 py-3">
        {imported.length > 0 && (
          <Group title="Imported">
            {imported.map((t) => (
              <TraceItem
                key={t.id}
                trace={t}
                active={t.id === traceId}
                onSelect={onSelectTrace}
                onRemove={() => {
                  removeTrace(t.id)
                  if (t.id === traceId) onSelectTrace(samples[0]!.id)
                }}
              />
            ))}
          </Group>
        )}
        <Group title="Sample traces" icon={<FlaskConical className="size-3" />}>
          {samples.map((t) => (
            <TraceItem key={t.id} trace={t} active={t.id === traceId} onSelect={onSelectTrace} />
          ))}
        </Group>
        <p className="mx-2 mt-1 text-[11px] leading-relaxed text-subtle">
          Samples are hand-authored, illustrative traces with realistic timings, tokens and cache
          usage. They are not real recordings.
        </p>
      </ScrollArea>
      <div className="shrink-0 border-t border-line p-2">
        <Button
          variant="secondary"
          size="sm"
          className="w-full"
          leftIcon={<Upload className="size-3.5" />}
          onClick={() => setImportOpen(true)}
        >
          Import trace
        </Button>
      </div>
    </nav>
  )
}

function Group({
  title,
  icon,
  children,
}: {
  title: string
  icon?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="mb-4">
      <h2 className="mb-1.5 flex items-center gap-1.5 px-2 text-[10.5px] font-semibold tracking-wider text-subtle uppercase">
        {icon}
        {title}
      </h2>
      <ul className="flex flex-col gap-0.5">{children}</ul>
    </div>
  )
}

const TraceItem = memo(function TraceItem({
  trace,
  active,
  onSelect,
  onRemove,
}: {
  trace: Trace
  active: boolean
  onSelect: (id: string) => void
  onRemove?: () => void
}) {
  const stats = useMemo(() => {
    const tl = buildTimeline(trace)
    const totals = finalTotals(tl)
    const counts = new Map<string, number>()
    for (const s of tl.steps) {
      const key = s.kind === 'tool_result' && s.tool?.isError ? 'error' : s.kind
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return {
      duration: tl.durationMs,
      cost: totals.cost.total,
      errors: totals.errors,
      counts,
      total: tl.steps.length,
    }
  }, [trace])

  return (
    <li className="group relative">
      {active && (
        <motion.span
          layoutId="sidebar-active"
          className="absolute inset-0 rounded-lg border border-line-strong bg-surface-hover"
          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
        />
      )}
      <button
        type="button"
        onClick={() => onSelect(trace.id)}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative flex w-full cursor-pointer flex-col gap-1.5 rounded-lg px-2.5 py-2 text-left focus-ring transition-colors',
          !active && 'hover:bg-surface-2',
        )}
      >
        <span
          className={cn('truncate pr-5 text-[13px] font-medium', active ? 'text-fg' : 'text-fg/85')}
        >
          {trace.title}
        </span>
        <span className="flex h-1 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
          {(
            [
              'user',
              'thinking',
              'assistant',
              'tool_call',
              'tool_result',
              'subagent_start',
              'error',
            ] as const
          ).map((k) => {
            const n =
              (stats.counts.get(k) ?? 0) +
              (k === 'subagent_start' ? (stats.counts.get('subagent_end') ?? 0) : 0)
            return n ? (
              <span
                key={k}
                className={cn('h-full', STEP_KIND_META[k].solid)}
                style={{ width: `${(n / stats.total) * 100}%` }}
              />
            ) : null
          })}
        </span>
        <span className="flex items-center gap-2 font-mono text-[10.5px] text-subtle tabular-nums">
          <span>{stats.total} steps</span>
          <span>·</span>
          <span>{formatDuration(stats.duration)}</span>
          <span>·</span>
          <span>{formatCost(stats.cost)}</span>
          {stats.errors > 0 && <span className="ml-auto text-kind-error">{stats.errors} err</span>}
        </span>
      </button>
      {onRemove && (
        <IconButton
          size="sm"
          label={`Remove ${trace.title}`}
          icon={<Trash2 />}
          onClick={onRemove}
          className="absolute top-1 right-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
        />
      )}
    </li>
  )
})
