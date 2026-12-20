import { useId, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BarChart3, Table2 } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface DataTable {
  columns: string[]
  rows: ReactNode[][]
  /** Column indexes rendered right-aligned (numbers). */
  numeric?: number[]
}

/** A titled chart surface with an accessible data-table alternative. */
export function ChartCard({
  title,
  subtitle,
  table,
  legend,
  actions,
  className,
  children,
  index = 0,
  testId,
}: {
  title: string
  subtitle?: ReactNode
  table?: DataTable
  legend?: ReactNode
  actions?: ReactNode
  className?: string
  children: ReactNode
  /** Stagger order for the entrance animation. */
  index?: number
  testId?: string
}) {
  const [showTable, setShowTable] = useState(false)
  const headingId = useId()
  return (
    <motion.section
      aria-labelledby={headingId}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: Math.min(index, 8) * 0.05, ease: [0.16, 1, 0.3, 1] }}
      className={cn('flex min-w-0 flex-col rounded-xl glass', className)}
      data-testid={testId}
    >
      <header className="flex items-start gap-3 px-4 pt-3.5 pb-2">
        <div className="min-w-0">
          <h3 id={headingId} className="text-[13px] font-semibold text-fg">
            {title}
          </h3>
          {subtitle && <p className="mt-0.5 text-xs text-subtle">{subtitle}</p>}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {actions}
          {table && (
            <button
              type="button"
              aria-pressed={showTable}
              aria-label={showTable ? `Show ${title} chart` : `Show ${title} as a table`}
              title={showTable ? 'Show chart' : 'Show data table'}
              onClick={() => setShowTable((v) => !v)}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-subtle focus-ring transition-colors hover:bg-surface-hover hover:text-fg aria-pressed:bg-surface-hover aria-pressed:text-fg [&_svg]:size-3.5"
            >
              {showTable ? <BarChart3 /> : <Table2 />}
            </button>
          )}
        </div>
      </header>
      {legend && !showTable && <div className="px-4 pb-1">{legend}</div>}
      <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
        <AnimatePresence mode="wait" initial={false}>
          {showTable && table ? (
            <motion.div
              key="table"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="max-h-72 overflow-auto rounded-lg border border-line"
            >
              <table className="w-full text-left text-xs">
                <caption className="sr-only">{title}</caption>
                <thead className="sticky top-0 bg-bg-elevated">
                  <tr>
                    {table.columns.map((c, i) => (
                      <th
                        key={c}
                        scope="col"
                        className={cn(
                          'border-b border-line px-2.5 py-1.5 font-medium text-subtle',
                          table.numeric?.includes(i) && 'text-right',
                        )}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row, r) => (
                    <tr key={r} className="border-b border-line/60 last:border-0">
                      {row.map((cell, i) => (
                        <td
                          key={i}
                          className={cn(
                            'px-2.5 py-1.5 text-fg',
                            table.numeric?.includes(i) && 'text-right font-mono tabular-nums',
                          )}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </motion.div>
          ) : (
            <motion.div
              key="chart"
              className="flex min-h-0 flex-1 flex-col"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              {children}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  )
}

/** Legend row: swatch + label for each series (identity never relies on color alone). */
export function ChartLegend({
  items,
}: {
  items: { label: string; color: string; dashed?: boolean; value?: ReactNode }[]
}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-muted">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          {it.dashed !== undefined ? (
            <svg width="14" height="6" aria-hidden>
              <line
                x1="0"
                x2="14"
                y1="3"
                y2="3"
                stroke={it.color}
                strokeWidth="2"
                strokeDasharray={it.dashed ? '3 2' : undefined}
              />
            </svg>
          ) : (
            <span className="size-2 rounded-[3px]" style={{ background: it.color }} aria-hidden />
          )}
          {it.label}
          {it.value !== undefined && (
            <span className="font-mono text-fg tabular-nums">{it.value}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Shared floating tooltip for charts (positioned in the chart's own coordinate space). */
export function ChartTooltip({
  x,
  y,
  width,
  children,
}: {
  x: number
  y: number
  width: number
  children: ReactNode
}) {
  const flip = x > width * 0.6
  return (
    <div
      role="presentation"
      className="pointer-events-none absolute z-10 min-w-36 rounded-lg border border-line-strong bg-bg-elevated/95 px-2.5 py-2 text-xs shadow-elevated backdrop-blur-md"
      style={{
        left: x,
        top: y,
        transform: `translate(${flip ? 'calc(-100% - 12px)' : '12px'}, -50%)`,
      }}
    >
      {children}
    </div>
  )
}
