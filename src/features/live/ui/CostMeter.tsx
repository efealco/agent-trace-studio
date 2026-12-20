import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import type { Trace } from '@/core/trace/schema'
import { meterTotals } from './totals'
import { formatCost, formatDuration, formatNumber, formatPercent } from '@/design'
import { cn } from '@/lib/cn'

function useElapsed(trace: Trace, running: boolean): number {
  const recorded = typeof trace.meta.elapsedMs === 'number' ? trace.meta.elapsedMs : 0
  const startedAt = Date.parse(trace.createdAt)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [running])
  return running ? Math.max(recorded, now - startedAt) : recorded
}

/** Running cost / token meter for the current run. */
export function CostMeter({
  trace,
  running,
  maxIterations,
}: {
  trace: Trace
  running: boolean
  maxIterations: number
}) {
  const t = useMemo(() => meterTotals(trace), [trace])
  const elapsed = useElapsed(trace, running)
  const promptTokens = t.input + t.cacheRead + t.cacheWrite
  const hit = promptTokens ? t.cacheRead / promptTokens : 0

  return (
    <div
      className="grid grid-cols-3 gap-x-4 gap-y-3 rounded-xl border border-line-strong bg-bg-elevated/95 px-4 py-3 shadow-elevated @lg:grid-cols-6"
      aria-label="Run meter"
      data-testid="live-meter"
    >
      <Cell label="Cost" big>
        <motion.span
          key={formatCost(t.cost)}
          initial={{ opacity: 0.4, y: -3 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-block"
          data-testid="live-cost"
        >
          {formatCost(t.cost)}
        </motion.span>
      </Cell>
      <Cell
        label="Input"
        hint={
          t.cacheWrite ? `+${formatNumber(t.cacheWrite, { compact: true })} written` : undefined
        }
      >
        {formatNumber(promptTokens, { compact: true })}
      </Cell>
      <Cell label="Output">{formatNumber(t.output, { compact: true })}</Cell>
      <Cell label="Cache hit">
        <span className={cn(hit > 0.5 && 'text-kind-tool_result')}>{formatPercent(hit)}</span>
      </Cell>
      <Cell label="Turns" hint={`${t.toolCalls} tool call${t.toolCalls === 1 ? '' : 's'}`}>
        {t.turns}
        <span className="text-subtle">/{maxIterations}</span>
      </Cell>
      <Cell label="Elapsed">{formatDuration(elapsed)}</Cell>
    </div>
  )
}

function Cell({
  label,
  hint,
  big,
  children,
}: {
  label: string
  hint?: string
  big?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[10px] font-semibold tracking-wider text-subtle uppercase">
        {label}
      </span>
      <span
        className={cn(
          'truncate font-mono font-medium text-fg tabular-nums',
          big ? 'text-[15px]' : 'text-[13px]',
        )}
      >
        {children}
      </span>
      {hint && <span className="truncate text-[10.5px] text-subtle">{hint}</span>}
    </div>
  )
}
