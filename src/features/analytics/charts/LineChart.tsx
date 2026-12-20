import { useId, useMemo, useRef, useState } from 'react'
import { usePlaybackStore } from '@/core/playback/store'
import { cn } from '@/lib/cn'
import { formatClock } from '@/design'
import { useElementSize } from '@/features/timeline/useElementSize'
import { formatTick, niceTickStep, ticksBetween } from '@/features/timeline/ticks'
import { valueAt, type SeriesPoint } from '../metrics'
import { linear, niceTicks } from '../scales'
import { ChartTooltip } from './ChartCard'

export interface LineSeries {
  id: string
  label: string
  color: string
  points: SeriesPoint[]
  dashed?: boolean
}

const M = { top: 10, right: 12, bottom: 22, left: 52 }

function stepPath(
  points: readonly SeriesPoint[],
  x: (t: number) => number,
  y: (v: number) => number,
) {
  if (points.length === 0) return ''
  let d = `M${x(points[0]!.t)},${y(points[0]!.v)}`
  for (let i = 1; i < points.length; i++) {
    const p = points[i]!
    d += `H${x(p.t)}V${y(p.v)}`
  }
  return d
}

/**
 * Step-after line chart for cumulative series (cost, tokens). One y-axis only; a crosshair
 * tooltip on hover and, optionally, the playback cursor.
 */
export function LineChart({
  series,
  xMax,
  format,
  label,
  height: minHeight = 180,
  area = true,
  playbackCursor = false,
  fill = false,
}: {
  series: LineSeries[]
  xMax: number
  format: (v: number) => string
  label: string
  height?: number
  area?: boolean
  /** Draw the playback position (only meaningful for the loaded trace). */
  playbackCursor?: boolean
  /** Grow to the parent's height (with `height` as the minimum). */
  fill?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { width, height: measured } = useElementSize(ref)
  const height = fill ? Math.max(minHeight, Math.floor(measured)) : minHeight
  const gradId = useId()
  const [hoverT, setHoverT] = useState<number | null>(null)
  const yMax = Math.max(0, ...series.flatMap((s) => s.points.map((p) => p.v)))
  const yTicks = useMemo(() => niceTicks(yMax, 4), [yMax])
  const innerW = Math.max(10, width - M.left - M.right)
  const innerH = height - M.top - M.bottom
  const x = linear(0, xMax || 1, 0, innerW)
  const y = linear(0, yTicks[yTicks.length - 1] || 1, innerH, 0)
  const xStep = niceTickStep(xMax, innerW, 70)
  const xTicks = ticksBetween(0, xMax, xStep)

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left - M.left
    if (px < 0 || px > innerW) return setHoverT(null)
    setHoverT((px / innerW) * xMax)
  }

  return (
    <div
      ref={ref}
      className={cn('relative w-full', fill && 'min-h-0 flex-1')}
      style={{ minHeight, height: fill ? undefined : minHeight }}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          onPointerMove={onMove}
          onPointerLeave={() => setHoverT(null)}
          className="block touch-pan-y"
        >
          <defs>
            <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={series[0]?.color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={series[0]?.color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <g transform={`translate(${M.left},${M.top})`}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={0} x2={innerW} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text
                  x={-8}
                  y={y(t)}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="font-mono text-[10px] tabular-nums"
                  fill="var(--subtle)"
                >
                  {format(t)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text
                key={t}
                x={x(t)}
                y={innerH + 15}
                textAnchor={t === 0 ? 'start' : 'middle'}
                className="font-mono text-[10px] tabular-nums"
                fill="var(--subtle)"
              >
                {formatTick(t, xStep)}
              </text>
            ))}
            {area && series[0] && series[0].points.length > 0 && (
              <path
                d={`${stepPath(series[0].points, x, y)}V${innerH}H${x(series[0].points[0]!.t)}Z`}
                fill={`url(#${gradId})`}
              />
            )}
            {series.map((s) => (
              <path
                key={s.id}
                d={stepPath(s.points, x, y)}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeDasharray={s.dashed ? '5 3' : undefined}
              />
            ))}
            {playbackCursor && (
              <Cursor x={x} y={y} innerH={innerH} series={series[0]} xMax={xMax} />
            )}
            {hoverT !== null && (
              <g className="pointer-events-none">
                <line
                  x1={x(hoverT)}
                  x2={x(hoverT)}
                  y1={0}
                  y2={innerH}
                  stroke="var(--fg)"
                  strokeOpacity={0.35}
                />
                {series.map((s) => (
                  <circle
                    key={s.id}
                    cx={x(hoverT)}
                    cy={y(valueAt(s.points, hoverT))}
                    r={4}
                    fill={s.color}
                    stroke="var(--bg-elevated)"
                    strokeWidth={2}
                  />
                ))}
              </g>
            )}
          </g>
        </svg>
      )}
      {hoverT !== null && (
        <ChartTooltip x={M.left + x(hoverT)} y={height / 2} width={width}>
          <div className="mb-1 font-mono text-[11px] text-subtle">{formatClock(hoverT)}</div>
          {series.map((s) => (
            <div key={s.id} className="flex items-center gap-2">
              <span className="size-2 rounded-full" style={{ background: s.color }} />
              <span className="text-muted">{s.label}</span>
              <span className="ml-auto pl-3 font-mono text-fg tabular-nums">
                {format(valueAt(s.points, hoverT))}
              </span>
            </div>
          ))}
        </ChartTooltip>
      )}
    </div>
  )
}

function Cursor({
  x,
  y,
  innerH,
  series,
  xMax,
}: {
  x: (t: number) => number
  y: (v: number) => number
  innerH: number
  series: LineSeries | undefined
  xMax: number
}) {
  const timeMs = usePlaybackStore((s) => s.timeMs)
  const t = Math.min(timeMs, xMax)
  return (
    <g className="pointer-events-none" data-testid="chart-cursor">
      <line x1={x(t)} x2={x(t)} y1={0} y2={innerH} stroke="var(--accent)" strokeWidth={1.5} />
      {series && (
        <circle
          cx={x(t)}
          cy={y(valueAt(series.points, t))}
          r={4.5}
          fill="var(--accent)"
          stroke="var(--bg-elevated)"
          strokeWidth={2}
        />
      )}
    </g>
  )
}
