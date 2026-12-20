import { useRef, useState } from 'react'
import { useElementSize } from '@/features/timeline/useElementSize'
import { ChartTooltip } from './ChartCard'

export interface StackSegment {
  key: string
  label: string
  color: string
}

export interface StackRow {
  id: string
  label: string
  sublabel?: string
  dot?: string
  values: Record<string, number>
}

const ROW_H = 34
const LABEL_W = 132
const VALUE_W = 64

/** Horizontal stacked bars (one row per entity) with a 2px gap between segments. */
export function StackedBars({
  rows,
  segments,
  format,
  label,
}: {
  rows: StackRow[]
  segments: StackSegment[]
  format: (v: number) => string
  label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { width } = useElementSize(ref)
  const [hover, setHover] = useState<{ row: number; y: number; x: number } | null>(null)
  const totals = rows.map((r) => segments.reduce((a, s) => a + (r.values[s.key] ?? 0), 0))
  const max = Math.max(1, ...totals)
  const barW = Math.max(10, width - LABEL_W - VALUE_W)
  const height = rows.length * ROW_H

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} className="block">
          {rows.map((r, i) => {
            let x = LABEL_W
            const y = i * ROW_H
            const total = totals[i]!
            return (
              <g
                key={r.id}
                onPointerEnter={(e) => {
                  const box = ref.current?.getBoundingClientRect()
                  setHover({ row: i, y: y + ROW_H / 2, x: box ? e.clientX - box.left : LABEL_W })
                }}
                onPointerLeave={() => setHover(null)}
                opacity={hover && hover.row !== i ? 0.55 : 1}
                className="transition-opacity"
              >
                <rect x={0} y={y} width={width} height={ROW_H} fill="transparent" />
                {r.dot && <circle cx={5} cy={y + 12} r={3.5} fill={r.dot} />}
                <text
                  x={r.dot ? 14 : 0}
                  y={y + 12}
                  dominantBaseline="central"
                  className="text-[12px] font-medium"
                  fill="var(--fg)"
                >
                  {r.label.length > 17 ? `${r.label.slice(0, 16)}…` : r.label}
                </text>
                {r.sublabel && (
                  <text
                    x={r.dot ? 14 : 0}
                    y={y + 26}
                    dominantBaseline="central"
                    className="text-[10.5px]"
                    fill="var(--subtle)"
                  >
                    {r.sublabel}
                  </text>
                )}
                {segments.map((s) => {
                  const v = r.values[s.key] ?? 0
                  if (v <= 0) return null
                  const w = (v / max) * barW
                  const rect = (
                    <rect
                      key={s.key}
                      x={x}
                      y={y + 8}
                      width={Math.max(1, w - 2)}
                      height={ROW_H - 16}
                      rx={Math.min(3, w / 2)}
                      fill={s.color}
                    />
                  )
                  x += w
                  return rect
                })}
                <text
                  x={width}
                  y={y + ROW_H / 2}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="font-mono text-[11px] tabular-nums"
                  fill="var(--muted)"
                >
                  {format(total)}
                </text>
              </g>
            )
          })}
        </svg>
      )}
      {hover && rows[hover.row] && (
        <ChartTooltip x={Math.max(LABEL_W, hover.x)} y={hover.y} width={width}>
          <div className="mb-1 font-medium text-fg">{rows[hover.row]!.label}</div>
          {segments.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="size-2 rounded-[3px]" style={{ background: s.color }} />
              <span className="text-muted">{s.label}</span>
              <span className="ml-auto pl-3 font-mono text-fg tabular-nums">
                {format(rows[hover.row]!.values[s.key] ?? 0)}
              </span>
            </div>
          ))}
        </ChartTooltip>
      )}
    </div>
  )
}
