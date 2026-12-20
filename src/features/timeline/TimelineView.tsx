import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { motion, useReducedMotion } from 'motion/react'
import {
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  GanttChart,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import type { Timeline } from '@/core/playback/timeline'
import { pairToolSteps } from '@/core/trace/utils'
import { EmptyState, IconButton, ScrollArea, Toggle, agentColor, formatDuration } from '@/design'
import { cn } from '@/lib/cn'
import { Bars } from './Bars'
import { buildLayout, fitLaneHeight } from './layout'
import { criticalPath } from './criticalPath'
import { Axis, Grid, Highlights, Playhead } from './Overlays'
import { makeScale } from './scale'
import { clampWindow, zoomWindow, type ViewWindow } from './ticks'
import { useElementSize } from './useElementSize'
import { StepTooltip, type HoverInfo } from './StepTooltip'
import { Legend } from './Legend'
import { peakConcurrency } from './stats'

const LABEL_W = 196
const AXIS_H = 32

export default function TimelineView() {
  const timeline = usePlaybackStore((s) => s.timeline)
  if (!timeline || timeline.steps.length === 0) {
    return (
      <EmptyState
        icon={<GanttChart />}
        title="No trace loaded"
        description="Pick a trace from the sidebar to see its timeline."
      />
    )
  }
  return <TimelineChart key={timeline.trace.id} timeline={timeline} />
}

function fitWindow(durationMs: number): ViewWindow {
  return clampWindow({ start: -Infinity, end: Infinity }, Math.max(durationMs, 1))
}

function TimelineChart({ timeline }: { timeline: Timeline }) {
  const { steps, durationMs, indexById } = timeline
  const cursor = usePlaybackStore((s) => s.cursor)
  const selectedId = usePlaybackStore((s) => s.selectedStepId)
  const reduceMotion = useReducedMotion()

  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const [showCritical, setShowCritical] = useState(false)
  const [win, setWin] = useState<ViewWindow>(() => fitWindow(durationMs))
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)

  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<HTMLDivElement>(null)
  const { width } = useElementSize(chartRef)
  const { height: viewportH } = useElementSize(scrollRef)

  const laneH = useMemo(
    () => fitLaneHeight(steps, collapsed, viewportH - 8),
    [steps, collapsed, viewportH],
  )
  const layout = useMemo(() => buildLayout(steps, collapsed, laneH), [steps, collapsed, laneH])
  const critical = useMemo(() => criticalPath(steps), [steps])
  const pairs = useMemo(() => pairToolSteps(steps), [steps])
  const byId = useMemo(() => new Map(steps.map((s) => [s.id, s])), [steps])
  const peak = useMemo(() => peakConcurrency(layout.rows), [layout.rows])
  const scale = useMemo(() => makeScale(win, Math.max(1, width)), [win, width])
  const minSpan = Math.min(50, durationMs / 2 || 50)

  const update = useCallback(
    (fn: (w: ViewWindow) => ViewWindow) =>
      setWin((w) => clampWindow(fn(w), Math.max(durationMs, 1), minSpan)),
    [durationMs, minSpan],
  )
  const zoomBy = useCallback(
    (factor: number, anchor?: number) =>
      update((w) => zoomWindow(w, factor, anchor ?? (w.start + w.end) / 2)),
    [update],
  )
  const fit = useCallback(() => setWin(fitWindow(durationMs)), [durationMs])

  // Wheel: ctrl/cmd (and trackpad pinch) zooms around the pointer; horizontal / shift pans.
  const scaleRef = useRef(scale)
  useEffect(() => {
    scaleRef.current = scale
  })
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const chart = chartRef.current
      if (!chart) return
      const sc = scaleRef.current
      const r = chart.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const anchor = sc.ms(Math.min(r.width, Math.max(0, e.clientX - r.left)))
        zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022)), anchor)
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault()
        const d = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX
        const dms = (d / sc.width) * (sc.window.end - sc.window.start)
        update((w) => ({ start: w.start + dms, end: w.end + dms }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy, update])

  // Pointer: drag to pan, pinch to zoom, click to select, hover for tooltips.
  const gesture = useRef<{
    pointers: Map<number, { x: number; y: number }>
    startX: number
    startWin: ViewWindow
    moved: boolean
    downStep: string | null
    pinchDist: number
  }>({ pointers: new Map(), startX: 0, startWin: win, moved: false, downStep: null, pinchDist: 0 })

  const stepIdFrom = (target: EventTarget | null): string | null => {
    const el = (target as Element | null)?.closest?.('[data-step-id]')
    return el?.getAttribute('data-step-id') ?? null
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    const g = gesture.current
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (g.pointers.size === 1) {
      g.startX = e.clientX
      g.startWin = scaleRef.current.window
      g.moved = false
      g.downStep = stepIdFrom(e.target)
    } else if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()]
      g.pinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y)
      g.moved = true
    }
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    const r = chartRef.current?.getBoundingClientRect()
    if (g.pointers.has(e.pointerId)) {
      g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (g.pointers.size === 2 && r) {
        const [a, b] = [...g.pointers.values()]
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y)
        if (g.pinchDist > 0 && dist > 0) {
          const mid = (a!.x + b!.x) / 2 - r.left
          zoomBy(dist / g.pinchDist, scaleRef.current.ms(mid))
        }
        g.pinchDist = dist
        return
      }
      const dx = e.clientX - g.startX
      if (!g.moved && Math.abs(dx) > 3) {
        g.moved = true
        e.currentTarget.setPointerCapture(e.pointerId)
        setHover(null)
      }
      if (g.moved && g.pointers.size === 1) {
        const span = g.startWin.end - g.startWin.start
        const dms = (dx / scaleRef.current.width) * span
        update(() => ({ start: g.startWin.start - dms, end: g.startWin.end - dms }))
        return
      }
    }
    if (g.moved && g.pointers.size > 0) return
    const id = stepIdFrom(e.target)
    if (!r || !rootRef.current) return
    const root = rootRef.current.getBoundingClientRect()
    if (id) {
      setHover({
        id,
        x: e.clientX - root.left,
        y: e.clientY - root.top,
        bw: root.width,
        bh: root.height,
      })
      if (usePlaybackStore.getState().hoveredStepId !== id)
        usePlaybackStore.getState().hoverStep(id)
    } else if (hover) {
      setHover(null)
      usePlaybackStore.getState().hoverStep(null)
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    const wasMoved = g.moved
    g.pointers.delete(e.pointerId)
    if (g.pointers.size === 0) {
      if (!wasMoved && g.downStep && g.downStep === stepIdFrom(e.target)) {
        usePlaybackStore.getState().selectStep(g.downStep)
        setFocusId(g.downStep)
      }
      g.moved = false
      g.downStep = null
    }
  }

  const onPointerLeave = () => {
    setHover(null)
    if (usePlaybackStore.getState().hoveredStepId) usePlaybackStore.getState().hoverStep(null)
  }

  // Keyboard focus moves along the row (roving tabindex).
  const tabStop = focusId ?? selectedId ?? steps[0]?.id ?? null
  const pendingFocus = useRef<string | null>(null)
  const onFocusMove = useCallback(
    (fromId: string, dir: 1 | -1) => {
      const from = byId.get(fromId)
      const row = layout.rows.find((r) => r.agent === from?.agent)
      if (!row) return
      const i = row.steps.findIndex((s) => s.id === fromId)
      const next = row.steps[i + dir]
      if (!next) return
      pendingFocus.current = next.id
      setFocusId(next.id)
      const w = scaleRef.current.window
      if (next.startMs < w.start || next.startMs > w.end) {
        update((cur) => {
          const span = cur.end - cur.start
          return { start: next.startMs - span * 0.3, end: next.startMs + span * 0.7 }
        })
      }
    },
    [byId, layout.rows, update],
  )
  useEffect(() => {
    if (!pendingFocus.current) return
    const el = chartRef.current?.querySelector<SVGGElement>(
      `[data-step-id="${CSS.escape(pendingFocus.current)}"]`,
    )
    el?.focus()
    pendingFocus.current = null
  })
  const onActivate = useCallback((id: string) => usePlaybackStore.getState().selectStep(id), [])

  const onChartKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === '+' || e.key === '=') zoomBy(1.5)
    else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.5)
    else if (e.key === '0') fit()
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  const seek = useCallback((ms: number) => usePlaybackStore.getState().seek(ms), [])
  const follow = useCallback(
    (t: number) =>
      update((w) => {
        const span = w.end - w.start
        return { start: t - span * 0.1, end: t + span * 0.9 }
      }),
    [update],
  )

  const toggleRow = (agent: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(agent)) next.delete(agent)
      else next.add(agent)
      return next
    })
  const allCollapsed = collapsed.size === layout.rows.length
  const zoom = (Math.max(durationMs, 1) * 1.04) / (win.end - win.start)

  return (
    <div
      ref={rootRef}
      className="relative flex h-full min-h-0 flex-col [--tl-bar-text:white] dark:[--tl-bar-text:oklch(0.17_0.01_275)]"
    >
      {/* Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2">
        <div className="flex items-center gap-3 text-xs text-subtle tabular-nums">
          <span>
            <span className="text-fg">{layout.rows.length}</span>{' '}
            {layout.rows.length === 1 ? 'agent' : 'agents'}
          </span>
          <span aria-hidden className="h-3 w-px bg-line-strong" />
          <span>
            <span className="text-fg">{steps.length}</span> steps
          </span>
          <span aria-hidden className="h-3 w-px bg-line-strong" />
          <span>
            <span className="text-fg">{formatDuration(durationMs)}</span> wall time
          </span>
          {peak > 1 && (
            <>
              <span aria-hidden className="h-3 w-px bg-line-strong" />
              <span>
                <span className="text-fg">{peak}</span> agents in parallel at peak
              </span>
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-3">
          <Toggle
            checked={showCritical}
            onChange={setShowCritical}
            label="Critical path"
            showLabel
          />
          <span aria-hidden className="h-4 w-px bg-line-strong" />
          <div className="flex items-center gap-0.5" role="group" aria-label="Zoom">
            <IconButton
              size="sm"
              label="Zoom out"
              icon={<ZoomOut />}
              onClick={() => zoomBy(1 / 1.6)}
              disabled={zoom <= 1.001}
            />
            <span
              className="w-11 text-center font-mono text-[11px] text-muted tabular-nums"
              aria-live="polite"
              data-testid="timeline-zoom"
            >
              {zoom < 10 ? zoom.toFixed(1) : Math.round(zoom)}×
            </span>
            <IconButton size="sm" label="Zoom in" icon={<ZoomIn />} onClick={() => zoomBy(1.6)} />
            <IconButton size="sm" label="Fit to view" icon={<Maximize2 />} onClick={fit} />
            <IconButton
              size="sm"
              label={allCollapsed ? 'Expand all agents' : 'Collapse all agents'}
              icon={allCollapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}
              onClick={() =>
                setCollapsed(allCollapsed ? new Set() : new Set(layout.rows.map((r) => r.agent)))
              }
            />
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="relative flex min-h-0 flex-1 flex-col" data-testid="timeline">
        <div className="flex shrink-0 border-b border-line bg-bg/60" style={{ height: AXIS_H }}>
          <div
            className="flex shrink-0 items-center border-r border-line px-4 text-[10.5px] font-medium tracking-wider text-subtle uppercase"
            style={{ width: LABEL_W }}
          >
            Agents
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <Axis scale={scale} durationMs={durationMs} onSeek={seek} />
          </div>
        </div>

        <ScrollArea ref={scrollRef} className="flex-1">
          <div className="flex min-h-full">
            <ul
              className="shrink-0 border-r border-line"
              style={{ width: LABEL_W }}
              aria-label="Agents"
            >
              {layout.rows.map((row) => (
                <li
                  key={row.agent}
                  className="flex items-start border-b border-line/60"
                  style={{ height: row.height }}
                >
                  <button
                    type="button"
                    onClick={() => toggleRow(row.agent)}
                    aria-expanded={!row.collapsed}
                    aria-label={`${row.agent}: ${row.steps.length} steps, ${formatDuration(row.endMs - row.startMs)}`}
                    className="group flex h-full w-full cursor-pointer items-start gap-1.5 px-2 text-left focus-ring hover:bg-surface-hover/60"
                    style={{ paddingLeft: 8 + row.depth * 12, paddingTop: row.collapsed ? 5 : 8 }}
                  >
                    <ChevronRight
                      className={cn(
                        'mt-0.5 size-3.5 shrink-0 text-subtle transition-transform group-hover:text-fg',
                        !row.collapsed && 'rotate-90',
                      )}
                      aria-hidden
                    />
                    <span
                      className="mt-[5px] size-2 shrink-0 rounded-full"
                      style={{ background: agentColor(row.index) }}
                      aria-hidden
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[12.5px] font-medium text-fg">
                        {row.agent}
                      </span>
                      {!row.collapsed && (
                        <span className="truncate text-[11px] text-subtle tabular-nums">
                          {row.steps.length} steps · {formatDuration(row.endMs - row.startMs)}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div
              ref={chartRef}
              className="relative min-w-0 flex-1 overflow-hidden focus-ring"
              tabIndex={0}
              role="group"
              aria-label="Timeline chart. Plus and minus zoom, 0 fits; drag to pan; arrow keys move between steps."
              onKeyDown={onChartKey}
            >
              <motion.div
                initial={reduceMotion ? false : { clipPath: 'inset(0 100% 0 0)', opacity: 0.4 }}
                animate={{ clipPath: 'inset(0 0% 0 0)', opacity: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
              >
                <svg
                  width={scale.width}
                  height={layout.height}
                  className="block touch-pan-y select-none"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onPointerLeave={onPointerLeave}
                  data-testid="timeline-svg"
                >
                  <rect width={scale.width} height={layout.height} fill="transparent" />
                  {layout.rows.map((row) => (
                    <line
                      key={row.agent}
                      x1={0}
                      x2={scale.width}
                      y1={row.y + row.height - 0.5}
                      y2={row.y + row.height - 0.5}
                      stroke="var(--line)"
                      strokeOpacity={0.6}
                    />
                  ))}
                  <Grid scale={scale} height={layout.height} />
                  {width > 0 && (
                    <Bars
                      steps={steps}
                      layout={layout}
                      scale={scale}
                      cursor={cursor}
                      indexById={indexById}
                      critical={showCritical ? critical : null}
                      pairs={pairs}
                      focusId={tabStop}
                      onFocusMove={onFocusMove}
                      onActivate={onActivate}
                    />
                  )}
                  <Highlights layout={layout} scale={scale} byId={byId} />
                </svg>
              </motion.div>
            </div>
          </div>
        </ScrollArea>

        {width > 0 && (
          <div
            className="pointer-events-none absolute inset-y-0 right-0 overflow-hidden"
            style={{ left: LABEL_W + 1, width: scale.width }}
          >
            <Playhead
              scale={scale}
              top={AXIS_H}
              durationMs={durationMs}
              onSeek={seek}
              onFollow={follow}
            />
          </div>
        )}
      </div>

      <Legend critical={critical} showCritical={showCritical} byId={byId} />

      {hover && (
        <StepTooltip
          info={hover}
          timeline={timeline}
          onCriticalPath={showCritical && critical.set.has(hover.id)}
        />
      )}
    </div>
  )
}
