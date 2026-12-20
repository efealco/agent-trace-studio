import { useMemo, useRef, useState } from 'react'
import { formatDuration } from '@/design'
import { useElementSize } from '@/features/timeline/useElementSize'
import type { Bin, ToolMetrics } from '../metrics'
import { formatMsShort, linear, log, niceTicks } from '../scales'
import { ChartTooltip } from './ChartCard'

/** Latency histogram on logarithmic bins. */
export function Histogram({
  bins,
  label,
  height = 150,
}: {
  bins: Bin[]
  label: string
  height?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { width } = useElementSize(ref)
  const [hover, setHover] = useState<number | null>(null)
  const M = { top: 8, right: 4, bottom: 20, left: 28 }
  const innerW = Math.max(10, width - M.left - M.right)
  const innerH = height - M.top - M.bottom
  const maxCount = Math.max(1, ...bins.map((b) => b.count))
  const yTicks = niceTicks(maxCount, 3).filter((t) => Number.isInteger(t))
  const y = linear(0, yTicks[yTicks.length - 1] ?? maxCount, innerH, 0)
  const bw = innerW / Math.max(1, bins.length)

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} className="block">
          <g transform={`translate(${M.left},${M.top})`}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={0} x2={innerW} y1={y(t)} y2={y(t)} stroke="var(--line)" />
                <text
                  x={-6}
                  y={y(t)}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="font-mono text-[10px]"
                  fill="var(--subtle)"
                >
                  {t}
                </text>
              </g>
            ))}
            {bins.map((b, i) => {
              const h = innerH - y(b.count)
              return (
                <g
                  key={b.x0}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                >
                  <rect x={i * bw} y={0} width={bw} height={innerH} fill="transparent" />
                  {b.count > 0 && (
                    <path
                      d={roundedTop(i * bw + 1, y(b.count), bw - 2, h, 4)}
                      fill="var(--kind-tool_result)"
                      opacity={hover === null || hover === i ? 0.9 : 0.45}
                    />
                  )}
                </g>
              )
            })}
            {bins.map((b, i) =>
              bins.length <= 8 || i % 2 === 0 ? (
                <text
                  key={`l${b.x0}`}
                  x={i * bw}
                  y={innerH + 14}
                  textAnchor={i === 0 ? 'start' : 'middle'}
                  className="font-mono text-[10px]"
                  fill="var(--subtle)"
                >
                  {formatMsShort(b.x0)}
                </text>
              ) : null,
            )}
            <line x1={0} x2={innerW} y1={innerH} y2={innerH} stroke="var(--line-strong)" />
          </g>
        </svg>
      )}
      {hover !== null && bins[hover] && (
        <ChartTooltip x={M.left + (hover + 0.5) * bw} y={height / 2} width={width}>
          <div className="text-muted">
            {formatMsShort(bins[hover]!.x0)}–{formatMsShort(bins[hover]!.x1)}
          </div>
          <div className="font-mono text-fg">
            {bins[hover]!.count} {bins[hover]!.count === 1 ? 'call' : 'calls'}
          </div>
        </ChartTooltip>
      )}
    </div>
  )
}

function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

const ROW_H = 30
const LABEL_W = 120

/** Per-tool box plot (min, quartiles, median, max) on a log scale, with every call as a dot. */
export function BoxPlot({ tools, label }: { tools: ToolMetrics[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const { width } = useElementSize(ref)
  const [hover, setHover] = useState<number | null>(null)
  const rows = tools.filter((t) => t.latencies.length > 0)
  const all = rows.flatMap((t) => t.latencies.map((v) => Math.max(v, 5)))
  const lo = Math.min(...all, 1000)
  const hi = Math.max(...all, 10)
  const d0 = 10 ** Math.floor(Math.log10(lo))
  const d1 = 10 ** Math.ceil(Math.log10(hi))
  const innerW = Math.max(10, width - LABEL_W - 22)
  const x = log(d0, d1, 0, innerW)
  const ticks = useMemo(() => {
    const out: number[] = []
    for (let p = d0; p <= d1; p *= 10) out.push(p)
    return out
  }, [d0, d1])
  const height = rows.length * ROW_H + 20

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} className="block">
          <g transform={`translate(${LABEL_W},0)`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={x(t)} x2={x(t)} y1={0} y2={rows.length * ROW_H} stroke="var(--line)" />
                <text
                  x={x(t)}
                  y={rows.length * ROW_H + 14}
                  textAnchor={t === d1 ? 'end' : 'middle'}
                  className="font-mono text-[10px]"
                  fill="var(--subtle)"
                >
                  {formatMsShort(t)}
                </text>
              </g>
            ))}
          </g>
          {rows.map((t, i) => {
            const cy = i * ROW_H + ROW_H / 2
            const s = t.stats
            const X = (v: number) => LABEL_W + x(Math.max(v, 5))
            return (
              <g
                key={t.name}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                opacity={hover === null || hover === i ? 1 : 0.5}
                className="transition-opacity"
              >
                <rect x={0} y={i * ROW_H} width={width} height={ROW_H} fill="transparent" />
                <text
                  x={0}
                  y={cy}
                  dominantBaseline="central"
                  className="font-mono text-[11px]"
                  fill="var(--fg)"
                >
                  {t.name.length > 16 ? `${t.name.slice(0, 15)}…` : t.name}
                </text>
                {t.latencies.length >= 3 && (
                  <>
                    <line
                      x1={X(s.min)}
                      x2={X(s.max)}
                      y1={cy}
                      y2={cy}
                      stroke="var(--muted)"
                      strokeOpacity={0.6}
                    />
                    <rect
                      x={X(s.q1)}
                      y={cy - 7}
                      width={Math.max(2, X(s.q3) - X(s.q1))}
                      height={14}
                      rx={3}
                      fill="var(--kind-tool_call)"
                      fillOpacity={0.22}
                      stroke="var(--kind-tool_call)"
                      strokeOpacity={0.7}
                    />
                    <line
                      x1={X(s.median)}
                      x2={X(s.median)}
                      y1={cy - 7}
                      y2={cy + 7}
                      stroke="var(--kind-tool_call)"
                      strokeWidth={2}
                    />
                  </>
                )}
                {t.latencies.map((v, j) => (
                  <circle
                    key={j}
                    cx={X(v)}
                    cy={cy + ((j % 3) - 1) * 3}
                    r={2.25}
                    fill="var(--fg)"
                    fillOpacity={0.75}
                  />
                ))}
              </g>
            )
          })}
        </svg>
      )}
      {hover !== null && rows[hover] && (
        <ChartTooltip
          x={LABEL_W + x(Math.max(rows[hover]!.stats.median, 5))}
          y={hover * ROW_H + ROW_H / 2}
          width={width}
        >
          <div className="mb-1 font-mono font-medium text-fg">{rows[hover]!.name}</div>
          {(
            [
              ['Calls', String(rows[hover]!.latencies.length)],
              ['Median', formatDuration(rows[hover]!.stats.median)],
              [
                'p25–p75',
                `${formatDuration(rows[hover]!.stats.q1)} – ${formatDuration(rows[hover]!.stats.q3)}`,
              ],
              ['Max', formatDuration(rows[hover]!.stats.max)],
              ...(rows[hover]!.errors ? [['Failed', String(rows[hover]!.errors)]] : []),
            ] as [string, string][]
          ).map(([k, v]) => (
            <div key={k} className="flex gap-3">
              <span className="text-muted">{k}</span>
              <span className="ml-auto font-mono text-fg tabular-nums">{v}</span>
            </div>
          ))}
        </ChartTooltip>
      )}
    </div>
  )
}
