import { useLayoutEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import type { Timeline } from '@/core/playback/timeline'
import { stepSummary, stepTitle, totalTokens } from '@/core/trace/utils'
import { KindBadge, formatClock, formatCost, formatDuration, formatTokens } from '@/design'

export interface HoverInfo {
  id: string
  /** Pointer position relative to the view root. */
  x: number
  y: number
  /** Size of the view root, for edge flipping. */
  bw: number
  bh: number
}

/** Floating details for the hovered bar: kind, title, duration, tokens, cost. */
export function StepTooltip({
  info,
  timeline,
  onCriticalPath,
}: {
  info: HoverInfo
  timeline: Timeline
  onCriticalPath: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 280, h: 140 })
  const i = timeline.indexById.get(info.id)
  const step = i === undefined ? undefined : timeline.steps[i]
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setSize((s) =>
      Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: r.width, h: r.height },
    )
  }, [info.id])
  if (!step || i === undefined) return null
  const cost = timeline.stepCosts[i]?.total ?? 0
  const tokens = step.usage ? totalTokens(step.usage) : 0
  const summary = stepSummary(step, 110)
  const maxX = info.bw - size.w - 8
  const left = Math.max(8, Math.min(maxX, info.x + 14))
  const below = info.y + 18 + size.h < info.bh - 8
  const top = below ? info.y + 18 : Math.max(8, info.y - size.h - 12)

  return (
    <motion.div
      ref={ref}
      role="tooltip"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.12 }}
      className="pointer-events-none absolute z-40 w-[280px] rounded-lg border border-line-strong bg-bg-elevated/95 p-3 shadow-elevated backdrop-blur-md"
      style={{ left, top }}
      data-testid="timeline-tooltip"
    >
      <div className="flex items-center gap-2">
        <KindBadge step={step} />
        <span className="ml-auto truncate text-[11px] text-subtle">{step.agent}</span>
      </div>
      <div className="mt-2 truncate font-mono text-[13px] font-medium text-fg">
        {stepTitle(step)}
      </div>
      {summary && (
        <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-muted">{summary}</p>
      )}
      <dl className="mt-2.5 grid grid-cols-4 gap-2 border-t border-line pt-2.5 text-[11px]">
        {[
          ['Start', formatClock(step.startMs)],
          ['Duration', formatDuration(step.durationMs)],
          ['Tokens', tokens ? formatTokens(tokens).replace(' tok', '') : '—'],
          ['Cost', cost ? formatCost(cost) : '—'],
        ].map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-[10px] tracking-wider text-subtle uppercase">{k}</dt>
            <dd className="truncate font-mono text-fg tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {onCriticalPath && (
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-accent/12 px-2 py-0.5 text-[10.5px] font-medium text-accent">
          <span className="size-1.5 rounded-full bg-accent" /> On the critical path
        </div>
      )}
    </motion.div>
  )
}
