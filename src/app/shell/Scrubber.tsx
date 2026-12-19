import { useCallback, useMemo, useRef, useState } from 'react'
import { usePlaybackStore } from '@/core/playback/store'
import { stepTitle } from '@/core/trace/utils'
import { formatClock, stepKindMeta } from '@/design'
import { cn } from '@/lib/cn'

/** Timeline scrubber with per-step markers colored by kind. Drag or click to seek. */
export function Scrubber() {
  const timeline = usePlaybackStore((s) => s.timeline)
  const timeMs = usePlaybackStore((s) => s.timeMs)
  const durationMs = usePlaybackStore((s) => s.durationMs)
  const seek = usePlaybackStore((s) => s.seek)
  const pause = usePlaybackStore((s) => s.pause)
  const selectedStepId = usePlaybackStore((s) => s.selectedStepId)
  const ref = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; t: number; w: number } | null>(null)
  const dragging = useRef(false)

  const timeAt = useCallback(
    (clientX: number) => {
      const r = ref.current!.getBoundingClientRect()
      const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width))
      return { x: ratio * r.width, t: ratio * durationMs, w: r.width }
    },
    [durationMs],
  )

  const markers = useMemo(() => {
    if (!timeline || timeline.durationMs === 0) return []
    return timeline.steps.map((s) => ({
      step: s,
      left: (s.startMs / timeline.durationMs) * 100,
      meta: stepKindMeta(s),
    }))
  }, [timeline])

  const nearest = useMemo(() => {
    if (!hover || !timeline) return null
    let best = null as (typeof markers)[number] | null
    let bestD = Infinity
    for (const m of markers) {
      const d = Math.abs(m.step.startMs - hover.t)
      if (d < bestD) {
        bestD = d
        best = m
      }
    }
    return bestD < durationMs * 0.02 ? best : null
  }, [hover, markers, timeline, durationMs])

  const progress = durationMs ? (timeMs / durationMs) * 100 : 0

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="Playback position"
      aria-valuemin={0}
      aria-valuemax={Math.round(durationMs)}
      aria-valuenow={Math.round(timeMs)}
      aria-valuetext={`${formatClock(timeMs)} of ${formatClock(durationMs)}`}
      data-testid="scrubber"
      className="group relative h-8 flex-1 cursor-pointer touch-none rounded-md focus-ring select-none"
      onKeyDown={(e) => {
        if (e.key === 'Home') {
          e.preventDefault()
          seek(0)
        } else if (e.key === 'End') {
          e.preventDefault()
          seek(durationMs)
        }
      }}
      onPointerDown={(e) => {
        if (!timeline) return
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        pause()
        seek(timeAt(e.clientX).t)
      }}
      onPointerMove={(e) => {
        if (!timeline) return
        const pos = timeAt(e.clientX)
        setHover(pos)
        if (dragging.current) seek(pos.t)
      }}
      onPointerUp={(e) => {
        dragging.current = false
        e.currentTarget.releasePointerCapture(e.pointerId)
      }}
      onPointerLeave={() => setHover(null)}
    >
      {/* track */}
      <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-surface-2 ring-1 ring-line">
        <div className="h-full rounded-full bg-accent-gradient" style={{ width: `${progress}%` }} />
      </div>
      {/* step markers */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bottom-0" aria-hidden>
        {markers.map(({ step, left, meta }) => {
          const isErr = meta.color === 'error'
          const passed = step.startMs <= timeMs
          return (
            <span
              key={step.id}
              className={cn(
                'absolute top-1/2 w-[2px] -translate-x-1/2 rounded-full transition-[height,opacity] duration-200',
                meta.solid,
                isErr ? 'h-4' : 'h-2.5',
                passed ? 'opacity-95' : 'opacity-35',
                step.id === selectedStepId && 'h-5 w-[3px] opacity-100',
              )}
              style={{ left: `${left}%`, transform: 'translate(-50%, -50%)' }}
            />
          )
        })}
      </div>
      {/* thumb */}
      <div
        className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent shadow-[0_0_0_4px_color-mix(in_oklch,var(--accent)_25%,transparent),0_2px_8px_rgb(0_0_0/0.4)] transition-transform group-active:scale-110"
        style={{ left: `${progress}%` }}
        aria-hidden
      />
      {/* hover tooltip */}
      {hover && (
        <div
          className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-md border border-line-strong bg-bg-elevated px-2 py-1 text-[11px] whitespace-nowrap shadow-elevated"
          style={{ left: Math.max(60, Math.min(hover.x, hover.w - 60)) }}
        >
          <span className="font-mono text-muted tabular-nums">
            {formatClock(nearest ? nearest.step.startMs : hover.t)}
          </span>
          {nearest && (
            <span className={cn('ml-2 font-medium', nearest.meta.text)}>
              {stepTitle(nearest.step)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
