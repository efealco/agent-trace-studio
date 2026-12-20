import { memo, useMemo, type KeyboardEvent } from 'react'
import type { Step } from '@/core/trace/schema'
import { stepTitle, stepEndMs } from '@/core/trace/utils'
import { agentColor, formatDuration, stepKindMeta } from '@/design'
import type { TimelineLayout } from './layout'
import type { TimeScale } from './scale'
import type { CriticalPath } from './criticalPath'

export interface BarsProps {
  steps: readonly Step[]
  layout: TimelineLayout
  scale: TimeScale
  /** Index of the last started step (playback cursor); later steps are dimmed. */
  cursor: number
  indexById: ReadonlyMap<string, number>
  critical: CriticalPath | null
  pairs: ReadonlyMap<string, Step>
  focusId: string | null
  onFocusMove: (fromId: string, dir: 1 | -1) => void
  onActivate: (id: string) => void
}

const CHAR_W = 6.1

function truncate(text: string, px: number): string | null {
  const max = Math.floor((px - 12) / CHAR_W)
  if (max < 3) return null
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Bars, markers and connectors. Re-renders on zoom/pan and cursor changes only. */
export const Bars = memo(function Bars({
  steps,
  layout,
  scale,
  cursor,
  indexById,
  critical,
  pairs,
  focusId,
  onFocusMove,
  onActivate,
}: BarsProps) {
  const { x, window: win } = scale
  const byId = useMemo(() => new Map(steps.map((s) => [s.id, s])), [steps])

  const visible = useMemo(() => {
    const pad = (win.end - win.start) * 0.02
    return steps.filter((s) => stepEndMs(s) >= win.start - pad && s.startMs <= win.end + pad)
  }, [steps, win.start, win.end])

  const center = (s: Step) => {
    const p = layout.pos.get(s.id)
    return p ? p.y + p.h / 2 : 0
  }

  const connectors = useMemo(() => {
    const out: { key: string; d: string; kind: 'tool' | 'spawn'; critical: boolean }[] = []
    const critEdges = new Set(critical?.edges.map(([a, b]) => `${a}>${b}`) ?? [])
    const isCrit = (a: string, b: string) => critEdges.has(`${a}>${b}`)
    const curve = (x1: number, y1: number, x2: number, y2: number) => {
      const dx = Math.max(12, Math.abs(x2 - x1) * 0.5)
      return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`
    }
    for (const s of visible) {
      if (s.kind === 'tool_call') {
        const r = pairs.get(s.id)
        if (!r) continue
        const y1 = center(s)
        const y2 = center(r)
        const x1 = x(stepEndMs(s))
        const x2 = x(r.startMs)
        if (Math.abs(y1 - y2) < 1 && x2 - x1 < 6) continue // touching bars in the same lane
        out.push({
          key: `t-${s.id}`,
          d: curve(x1, y1, x2, y2),
          kind: 'tool',
          critical: isCrit(s.id, r.id),
        })
      }
      if (s.kind === 'subagent_start' && s.parentId) {
        const p = byId.get(s.parentId)
        if (!p) continue
        out.push({
          key: `s-${s.id}`,
          d: curve(x(stepEndMs(p)), center(p), x(s.startMs), center(s)),
          kind: 'spawn',
          critical: isCrit(p.id, s.id),
        })
      }
    }
    // Join: a subagent's last step feeds the spawn call's result.
    if (critical) {
      for (const [from, to] of critical.edges) {
        const a = byId.get(from)
        const b = byId.get(to)
        if (!a || !b || a.agent === b.agent) continue
        if (b.kind === 'subagent_start') continue
        out.push({
          key: `j-${from}-${to}`,
          d: curve(x(stepEndMs(a)), center(a), x(b.startMs), center(b)),
          kind: 'spawn',
          critical: true,
        })
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, pairs, byId, layout, scale, critical])

  const onKey = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      onActivate(id)
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      e.stopPropagation()
      onFocusMove(id, e.key === 'ArrowRight' ? 1 : -1)
    }
  }

  return (
    <g>
      {/* Agent lifetime bands make overlapping subagents obvious. */}
      {layout.rows.map((row) => {
        const x1 = Math.max(-4, x(row.startMs))
        const x2 = Math.min(scale.width + 4, x(row.endMs))
        if (x2 < 0 || x1 > scale.width) return null
        return (
          <rect
            key={`band-${row.agent}`}
            x={x1}
            y={row.y + 3}
            width={Math.max(2, x2 - x1)}
            height={row.height - 6}
            rx={6}
            fill={agentColor(row.index)}
            fillOpacity={0.07}
            stroke={agentColor(row.index)}
            strokeOpacity={0.22}
            strokeDasharray="3 3"
          />
        )
      })}

      <g fill="none" strokeLinecap="round">
        {connectors.map((c) => (
          <path
            key={c.key}
            d={c.d}
            stroke={
              c.critical
                ? 'var(--accent)'
                : c.kind === 'spawn'
                  ? 'var(--kind-subagent)'
                  : 'var(--kind-tool_result)'
            }
            strokeOpacity={c.critical ? 0.95 : critical ? 0.12 : 0.5}
            strokeWidth={c.critical ? 1.6 : 1}
            strokeDasharray={c.kind === 'spawn' ? '3 3' : undefined}
          />
        ))}
      </g>

      {visible.map((s) => {
        const p = layout.pos.get(s.id)
        if (!p) return null
        const meta = stepKindMeta(s)
        const i = indexById.get(s.id) ?? 0
        const future = i > cursor
        const onPath = critical?.set.has(s.id) ?? false
        const dim = critical ? !onPath : false
        const opacity = dim ? 0.22 : future ? 0.38 : 1
        const x1 = x(s.startMs)
        const w = x(stepEndMs(s)) - x1
        const title = stepTitle(s)
        const label = `${meta.label}: ${title}, ${formatDuration(s.durationMs)}${onPath ? ', on critical path' : ''}`
        const common = {
          'data-step-id': s.id,
          role: 'button',
          'aria-label': label,
          tabIndex: focusId === s.id ? 0 : -1,
          className: 'tl-bar cursor-pointer outline-none',
          onKeyDown: (e: KeyboardEvent<SVGGElement>) => onKey(e, s.id),
          opacity,
        } as const
        if (s.durationMs === 0 || w < 3) {
          // Instantaneous event: a diamond marker.
          const cx = x1 + Math.max(0, w) / 2
          const cy = p.y + p.h / 2
          const r = Math.min(6, p.h / 2 - 1)
          return (
            <g key={s.id} {...common}>
              <rect x={cx - 7} y={p.y - 1} width={14} height={p.h + 2} fill="transparent" />
              <path
                d={`M${cx},${cy - r} L${cx + r},${cy} L${cx},${cy + r} L${cx - r},${cy} Z`}
                fill={meta.cssVar}
                stroke="var(--bg)"
                strokeWidth={1.5}
              />
              {onPath && (
                <path
                  d={`M${cx},${cy - r - 3} L${cx + r + 3},${cy} L${cx},${cy + r + 3} L${cx - r - 3},${cy} Z`}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={1.25}
                />
              )}
            </g>
          )
        }
        const text = truncate(title, w)
        return (
          <g key={s.id} {...common}>
            <rect
              x={x1}
              y={p.y}
              width={Math.max(2, w)}
              height={p.h}
              rx={Math.min(4, p.h / 2, w / 2)}
              fill={meta.cssVar}
              fillOpacity={0.88}
              stroke={onPath ? 'var(--accent)' : 'var(--bg)'}
              strokeWidth={onPath ? 1.5 : 1}
              strokeOpacity={onPath ? 1 : 0.6}
            />
            {text && p.h >= 14 && (
              <text
                x={Math.max(x1, 0) + 6}
                y={p.y + p.h / 2}
                dominantBaseline="central"
                className="pointer-events-none font-mono text-[10.5px] font-medium"
                fill="var(--tl-bar-text)"
              >
                {truncate(title, Math.min(w, x1 + w - Math.max(x1, 0)))}
              </text>
            )}
          </g>
        )
      })}
    </g>
  )
})
