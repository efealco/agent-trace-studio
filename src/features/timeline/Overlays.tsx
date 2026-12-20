import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { usePlaybackStore } from '@/core/playback/store'
import type { Step } from '@/core/trace/schema'
import { stepEndMs } from '@/core/trace/utils'
import { formatClock } from '@/design'
import type { TimelineLayout } from './layout'
import type { TimeScale } from './scale'
import { formatTick, niceTickStep, ticksBetween } from './ticks'

function Outline({
  step,
  layout,
  scale,
  variant,
}: {
  step: Step | undefined
  layout: TimelineLayout
  scale: TimeScale
  variant: 'selected' | 'hovered'
}) {
  if (!step) return null
  const p = layout.pos.get(step.id)
  if (!p) return null
  const x1 = scale.x(step.startMs)
  const w = Math.max(10, scale.x(stepEndMs(step)) - x1)
  const cx =
    step.durationMs === 0 || w <= 10 ? x1 + Math.max(0, scale.x(stepEndMs(step)) - x1) / 2 : 0
  const isPoint = step.durationMs === 0 || scale.x(stepEndMs(step)) - x1 < 3
  const pad = variant === 'selected' ? 3 : 2
  return (
    <rect
      x={(isPoint ? cx - 8 : x1) - pad}
      y={p.y - pad}
      width={(isPoint ? 16 : w) + pad * 2}
      height={p.h + pad * 2}
      rx={6}
      fill="none"
      stroke="var(--fg)"
      strokeOpacity={variant === 'selected' ? 0.95 : 0.45}
      strokeWidth={variant === 'selected' ? 1.75 : 1.25}
      className="pointer-events-none"
    />
  )
}

/** Selection and cross-view hover outlines, isolated so the bars don't re-render. */
export function Highlights({
  layout,
  scale,
  byId,
}: {
  layout: TimelineLayout
  scale: TimeScale
  byId: ReadonlyMap<string, Step>
}) {
  const selectedId = usePlaybackStore((s) => s.selectedStepId)
  const hoveredId = usePlaybackStore((s) => s.hoveredStepId)
  return (
    <g>
      {hoveredId && hoveredId !== selectedId && (
        <Outline step={byId.get(hoveredId)} layout={layout} scale={scale} variant="hovered" />
      )}
      {selectedId && (
        <Outline step={byId.get(selectedId)} layout={layout} scale={scale} variant="selected" />
      )}
    </g>
  )
}

/** Vertical tick grid behind the rows. */
export function Grid({ scale, height }: { scale: TimeScale; height: number }) {
  const step = niceTickStep(scale.window.end - scale.window.start, scale.width)
  const ticks = ticksBetween(Math.max(0, scale.window.start), scale.window.end, step)
  return (
    <g className="pointer-events-none">
      {ticks.map((t) => (
        <line
          key={t}
          x1={scale.x(t)}
          x2={scale.x(t)}
          y1={0}
          y2={height}
          stroke="var(--line)"
          strokeWidth={1}
        />
      ))}
    </g>
  )
}

/** Time axis with adaptive ticks. Click or drag to seek. */
export function Axis({
  scale,
  durationMs,
  onSeek,
}: {
  scale: TimeScale
  durationMs: number
  onSeek: (ms: number) => void
}) {
  const step = niceTickStep(scale.window.end - scale.window.start, scale.width)
  const minor = step / 5
  const ticks = ticksBetween(
    Math.max(0, scale.window.start),
    Math.min(durationMs * 1.02, scale.window.end),
    step,
  )
  const minors = ticksBetween(
    Math.max(0, scale.window.start),
    Math.min(durationMs * 1.02, scale.window.end),
    minor,
  )
  const dragging = useRef(false)

  const seekFrom = (e: ReactPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    onSeek(Math.min(durationMs, Math.max(0, scale.ms(e.clientX - r.left))))
  }

  return (
    <svg
      width={scale.width}
      height={32}
      className="block cursor-ew-resize touch-none select-none"
      aria-hidden
      onPointerDown={(e) => {
        dragging.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        seekFrom(e)
      }}
      onPointerMove={(e) => dragging.current && seekFrom(e)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      data-testid="timeline-axis"
    >
      <rect width={scale.width} height={32} fill="transparent" />
      {minors.map((t) => (
        <line
          key={`m${t}`}
          x1={scale.x(t)}
          x2={scale.x(t)}
          y1={27}
          y2={32}
          stroke="var(--line-strong)"
        />
      ))}
      {ticks.map((t) => (
        <g key={t} transform={`translate(${scale.x(t)},0)`}>
          <line y1={20} y2={32} stroke="var(--subtle)" strokeOpacity={0.7} />
          <text x={4} y={14} className="font-mono text-[10.5px] tabular-nums" fill="var(--subtle)">
            {formatTick(t, step)}
          </text>
        </g>
      ))}
    </svg>
  )
}

/**
 * Playhead synced with the playback clock. Subscribes to `timeMs` itself (it changes every
 * frame while playing) and positions with a transform, so nothing else re-renders.
 */
export function Playhead({
  scale,
  top,
  durationMs,
  onSeek,
  onFollow,
}: {
  scale: TimeScale
  top: number
  durationMs: number
  onSeek: (ms: number) => void
  /** Called while playing when the playhead leaves the visible window. */
  onFollow: (ms: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const labelRef = useRef<HTMLSpanElement>(null)
  const sliderRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const applyRef = useRef<((t: number, playing: boolean) => void) | null>(null)
  const scaleRef = useRef(scale)
  const followRef = useRef(onFollow)
  useEffect(() => {
    scaleRef.current = scale
    followRef.current = onFollow
  })

  useEffect(() => {
    const apply = (t: number, playing: boolean) => {
      const sc = scaleRef.current
      const x = sc.x(t)
      const el = ref.current
      if (el) {
        el.style.transform = `translateX(${x}px)`
        el.style.opacity = x < -1 || x > sc.width + 1 ? '0' : '1'
      }
      if (labelRef.current) labelRef.current.textContent = formatClock(t)
      const pill = sliderRef.current
      if (pill) {
        // Keep the time pill inside the chart near the edges.
        const w = pill.offsetWidth
        const left = Math.min(Math.max(x - w / 2, 0), sc.width - w)
        pill.style.left = `${left - x}px`
      }
      sliderRef.current?.setAttribute('aria-valuenow', String(Math.round(t)))
      sliderRef.current?.setAttribute('aria-valuetext', formatClock(t))
      if (playing && !dragging.current) {
        const span = sc.window.end - sc.window.start
        if (t > sc.window.end - span * 0.04 || t < sc.window.start) followRef.current(t)
      }
    }
    applyRef.current = apply
    const s = usePlaybackStore.getState()
    apply(s.timeMs, s.playing)
    return usePlaybackStore.subscribe((st, prev) => {
      if (st.timeMs !== prev.timeMs || st.playing !== prev.playing) apply(st.timeMs, st.playing)
    })
  }, [])

  // Re-position when zooming/panning.
  useEffect(() => {
    applyRef.current?.(usePlaybackStore.getState().timeMs, false)
  }, [scale])

  const parentLeft = () => ref.current?.parentElement?.getBoundingClientRect().left ?? 0

  return (
    <div
      ref={ref}
      className="pointer-events-none absolute bottom-0 left-0 z-20 will-change-transform"
      style={{ top }}
      data-testid="timeline-playhead"
    >
      <div className="absolute top-0 bottom-0 -left-px w-[2px] bg-accent shadow-[0_0_12px_var(--accent)]" />
      <div
        role="slider"
        tabIndex={-1}
        aria-label="Timeline playhead"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs)}
        ref={sliderRef}
        className="pointer-events-auto absolute -top-[26px] cursor-ew-resize touch-none rounded-md bg-accent px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-accent-fg tabular-nums shadow-elevated select-none"
        onPointerDown={(e) => {
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!dragging.current) return
          const ms = scaleRef.current.ms(e.clientX - parentLeft())
          onSeek(Math.min(durationMs, Math.max(0, ms)))
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <span ref={labelRef}>0:00.0</span>
      </div>
    </div>
  )
}
