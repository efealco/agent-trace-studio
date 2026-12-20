import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  ReactFlow,
  useReactFlow,
  useViewport,
  type NodeMouseHandler,
} from '@xyflow/react'
import { useReducedMotion } from 'motion/react'
import { Map as MapIcon, Maximize, Minus, Play, Plus } from 'lucide-react'
import type { Timeline } from '@/core/playback/timeline'
import { usePlaybackStore } from '@/core/playback/store'
import { stepTitle } from '@/core/trace/utils'
import { Button, IconButton, Kbd, STEP_KIND_META, Toggle, agentColor, stepKindMeta } from '@/design'
import { cn } from '@/lib/cn'
import { GraphContext } from './context'
import { EdgeMarkers, TraceEdge } from './edges'
import { revealViewport, toFlow } from './flow'
import {
  GAP,
  getGraphLayout,
  navigate,
  NODE_W,
  type GraphLayout,
  type NavDirection,
} from './layout'
import { LaneNode, RegionNode, StepNode, type GraphFlowNode } from './nodes'
import { shortModel } from './format'

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3
const nodeTypes = { step: StepNode, region: RegionNode, lane: LaneNode }
const edgeTypes = { trace: TraceEdge }
const MIN_ZOOM = 0.08
const MAX_ZOOM = 1.6

/* ------------------------------------------------------------ canvas */

interface GraphCanvasProps {
  timeline: Timeline
}

export function GraphCanvas({ timeline }: GraphCanvasProps) {
  const layout = getGraphLayout(timeline.steps)
  const flow = useMemo(() => toFlow(timeline, layout), [timeline, layout])
  const reduceMotion = !!useReducedMotion()
  const rf = useReactFlow()
  const wrapRef = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const [showMinimap, setShowMinimap] = useState(true)
  const [announce, setAnnounce] = useState('')
  const cursor = usePlaybackStore((s) => s.cursor)
  const selectedId = usePlaybackStore((s) => s.selectedStepId)
  const hovering = usePlaybackStore(
    (s) => !!s.hoveredStepId && layout.nodeById.has(s.hoveredStepId),
  )
  const selectStep = usePlaybackStore((s) => s.selectStep)
  const hoverStep = usePlaybackStore((s) => s.hoverStep)
  const play = usePlaybackStore((s) => s.play)
  const [canvasWidth, setCanvasWidth] = useState(800)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setCanvasWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const ctx = useMemo(
    () => ({ layout, reduceMotion, canvasWidth }),
    [layout, reduceMotion, canvasWidth],
  )
  const duration = reduceMotion ? 0 : 650

  const size = useCallback(() => {
    const el = wrapRef.current
    return { width: el?.clientWidth ?? 800, height: el?.clientHeight ?? 600 }
  }, [])

  const reveal = useCallback(
    (id: string | undefined, force = false) => {
      const n = id ? layout.nodeById.get(id) : undefined
      if (!n) return
      const next = revealViewport(n, rf.getViewport(), size(), layout.height, force)
      // Linear interpolation: the default "fly-to" curve zooms out mid-flight, and
      // interrupting it (every step while playing) would ratchet the zoom down.
      if (next) void rf.setViewport(next, { duration, interpolate: 'linear', ease: easeOutCubic })
    },
    [layout, rf, size, duration],
  )

  // Initial camera: lanes fill the height at a readable zoom, start of the run (or the
  // current step) in view.
  const initialized = useRef<GraphLayout | null>(null)
  const onInit = useCallback(() => {
    if (initialized.current === layout) return
    initialized.current = layout
    const { width, height } = size()
    // Fit the lanes vertically, but never so close that only a couple of steps show.
    const byHeight = (height - 40) / (layout.height + 40)
    const byWidth = Math.max(0.7, width / (4 * (NODE_W + GAP)))
    const zoom = Math.max(0.45, Math.min(1, byHeight, byWidth))
    const fits = layout.height * zoom <= height
    const vp = { x: 24, y: fits ? (height - layout.height * zoom) / 2 : 16, zoom }
    const pb = usePlaybackStore.getState()
    const cur = pb.cursor >= 0 ? layout.nodes[pb.cursor] : undefined
    void rf.setViewport(vp)
    if (cur) {
      const next = revealViewport(cur, vp, { width, height }, layout.height)
      if (next) void rf.setViewport(next)
    }
  }, [layout, rf, size])

  useEffect(() => {
    // New trace in the same canvas instance: re-run the initial camera.
    if (initialized.current && initialized.current !== layout) onInit()
  }, [layout, onInit])

  // Follow playback: keep the active step in view.
  useEffect(() => {
    if (!follow || cursor < 0) return
    reveal(layout.nodes[cursor]?.id)
  }, [cursor, follow, layout, reveal])

  // Selection made elsewhere (list, inspector, keyboard): bring it into view.
  useEffect(() => {
    if (!selectedId || usePlaybackStore.getState().followCursor) return
    reveal(selectedId)
  }, [selectedId, reveal])

  const onNodeClick: NodeMouseHandler<GraphFlowNode> = useCallback(
    (_, node) => {
      if (node.type !== 'step') return
      const index = layout.nodeById.get(node.id)?.index ?? -1
      // Clicking a future (ghosted) step jumps playback there.
      selectStep(node.id, { seek: index > usePlaybackStore.getState().cursor })
    },
    [layout, selectStep],
  )
  const onNodeEnter: NodeMouseHandler<GraphFlowNode> = useCallback(
    (_, node) => node.type === 'step' && hoverStep(node.id),
    [hoverStep],
  )
  const onNodeLeave: NodeMouseHandler<GraphFlowNode> = useCallback(
    () => hoverStep(null),
    [hoverStep],
  )

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const map: Record<string, NavDirection> = {
        ArrowLeft: 'left',
        ArrowRight: 'right',
        ArrowUp: 'up',
        ArrowDown: 'down',
        Home: 'first',
        End: 'last',
      }
      const pb = usePlaybackStore.getState()
      if (e.key === 'Escape') {
        hoverStep(null)
        return
      }
      if (e.key === 'f' && !e.shiftKey) {
        e.stopPropagation()
        void rf.fitView({ padding: 0.08, duration })
        return
      }
      const dir = map[e.key]
      if (!dir || e.shiftKey) return
      e.preventDefault()
      e.stopPropagation()
      const from = pb.selectedStepId ?? layout.nodes[Math.max(0, pb.cursor)]?.id ?? null
      const to = navigate(layout, from, dir)
      if (!to) return
      const n = layout.nodeById.get(to)!
      selectStep(to, { seek: n.index > pb.cursor })
      reveal(to)
      setAnnounce(`${stepKindMeta(n.step).label}: ${stepTitle(n.step)}, ${n.step.agent}`)
    },
    [layout, selectStep, hoverStep, reveal, rf, duration],
  )

  const stopFollowOnUserPan = useCallback((event: MouseEvent | TouchEvent | null) => {
    // Programmatic moves have no event; a user drag/scroll turns following off.
    if (
      event &&
      (event.type === 'mousedown' || event.type === 'touchstart' || event.type === 'wheel')
    )
      setFollow(false)
  }, [])

  const fit = () => void rf.fitView({ padding: 0.08, duration })

  return (
    <GraphContext value={ctx}>
      <div className="flex h-full min-h-0 flex-col">
        <GraphToolbar
          layout={layout}
          cursor={cursor}
          follow={follow}
          onFollow={(v) => {
            setFollow(v)
            if (v) reveal(layout.nodes[Math.max(0, cursor)]?.id, true)
          }}
        />
        <div
          ref={wrapRef}
          className="ats-graph relative min-h-0 flex-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset"
          data-hovering={hovering || undefined}
          data-testid="graph-canvas"
          tabIndex={0}
          role="application"
          aria-roledescription="agent run graph"
          aria-label="Agent run graph. Arrow keys move between steps, Home and End jump to the first and last step, F fits the view."
          onKeyDown={onKeyDown}
        >
          <EdgeMarkers />
          <ReactFlow
            nodes={flow.nodes}
            edges={flow.edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={onInit}
            onNodeClick={onNodeClick}
            onNodeMouseEnter={onNodeEnter}
            onNodeMouseLeave={onNodeLeave}
            onMoveStart={stopFollowOnUserPan}
            nodesDraggable={false}
            nodesConnectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            elementsSelectable={false}
            disableKeyboardA11y
            zIndexMode="manual"
            onlyRenderVisibleElements={layout.nodes.length > 120}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            zoomOnDoubleClick={false}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} color="var(--g-dot)" />
            <LaneLabels layout={layout} />
            {showMinimap && (
              <MiniMap
                position="bottom-right"
                pannable
                zoomable
                ariaLabel="Graph overview"
                width={180}
                height={96}
                nodeBorderRadius={6}
                nodeStrokeWidth={0}
                nodeColor={minimapColor}
                offsetScale={4}
              />
            )}
            <Panel position="top-right" className="!m-3">
              <div className="flex items-center gap-0.5 rounded-xl glass p-1 shadow-elevated">
                <IconButton
                  size="sm"
                  label="Zoom in"
                  icon={<Plus />}
                  onClick={() => void rf.zoomIn({ duration: reduceMotion ? 0 : 200 })}
                />
                <IconButton
                  size="sm"
                  label="Zoom out"
                  icon={<Minus />}
                  onClick={() => void rf.zoomOut({ duration: reduceMotion ? 0 : 200 })}
                />
                <IconButton
                  size="sm"
                  label="Fit view"
                  shortcut="F"
                  icon={<Maximize />}
                  onClick={fit}
                />
                <span className="mx-0.5 h-4 w-px bg-line" />
                <IconButton
                  size="sm"
                  label={showMinimap ? 'Hide minimap' : 'Show minimap'}
                  icon={<MapIcon />}
                  active={showMinimap}
                  onClick={() => setShowMinimap((v) => !v)}
                />
              </div>
            </Panel>
            {cursor < 0 && (
              <Panel position="bottom-center" className="!mb-5">
                <div className="flex items-center gap-3 rounded-full glass py-1.5 pr-1.5 pl-4 text-xs text-muted shadow-elevated">
                  <span>
                    Press <Kbd>Space</Kbd> to watch the run unfold
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Play className="size-3.5" />}
                    onClick={play}
                    className="rounded-full"
                  >
                    Play
                  </Button>
                </div>
              </Panel>
            )}
          </ReactFlow>
          <div className="sr-only" aria-live="polite">
            {announce}
          </div>
        </div>
      </div>
    </GraphContext>
  )
}

function minimapColor(node: GraphFlowNode): string {
  if (node.type === 'step') return stepKindMeta(node.data.layout.step).cssVar
  if (node.type === 'region') return 'color-mix(in oklch, var(--kind-subagent) 14%, transparent)'
  return 'transparent'
}

/* ------------------------------------------------------- lane labels */

/** Agent labels pinned to the left edge, following the lanes as you pan and zoom. */
function LaneLabels({ layout }: { layout: GraphLayout }) {
  const { y, zoom } = useViewport()
  return (
    <div className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-0" aria-hidden>
      {layout.lanes.map((lane, i) => {
        const top = (lane.y + 10) * zoom + y
        const compact = lane.height * zoom < 64
        return (
          <div
            key={lane.agent}
            title={lane.agent}
            className="absolute left-3 flex items-center gap-1.5 rounded-full border border-line bg-bg-elevated/85 py-0.5 pr-2.5 pl-1.5 text-[11px] whitespace-nowrap shadow-sm backdrop-blur-md"
            style={{ transform: `translate3d(0, ${Math.round(top)}px, 0)` }}
          >
            <span
              className="size-2 rounded-full"
              style={{
                background: agentColor(i),
                boxShadow: `0 0 0 3px color-mix(in oklch, ${agentColor(i)} 22%, transparent)`,
              }}
            />
            {compact ? null : (
              <>
                <span style={{ paddingLeft: lane.depth * 6 }} className="font-semibold text-fg">
                  {lane.depth > 0 && <span className="mr-1 text-subtle">↳</span>}
                  {lane.agent}
                </span>
                {lane.model && (
                  <span className="font-mono text-[10px] text-subtle">
                    {shortModel(lane.model)}
                  </span>
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

/* ---------------------------------------------------------- toolbar */

const LEGEND = [
  STEP_KIND_META.user,
  STEP_KIND_META.assistant,
  STEP_KIND_META.thinking,
  STEP_KIND_META.tool_call,
  STEP_KIND_META.tool_result,
  STEP_KIND_META.subagent_start,
  STEP_KIND_META.error,
]

function GraphToolbar({
  layout,
  cursor,
  follow,
  onFollow,
}: {
  layout: GraphLayout
  cursor: number
  follow: boolean
  onFollow: (v: boolean) => void
}) {
  return (
    <div className="@container flex h-11 shrink-0 items-center gap-x-4 border-b border-line px-4">
      <ul className="hidden flex-wrap items-center gap-x-3 gap-y-1 @3xl:flex" aria-label="Legend">
        {LEGEND.map((m) => (
          <li key={m.label} className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className={cn('size-2 rounded-[3px]', m.solid)} />
            {m.color === 'subagent' ? 'Subagent' : m.short}
          </li>
        ))}
      </ul>
      <div className="ml-auto flex items-center gap-4">
        <span className="text-xs text-subtle tabular-nums">
          {layout.lanes.length} {layout.lanes.length === 1 ? 'agent' : 'agents'} ·{' '}
          <span className="text-fg">{Math.max(0, cursor + 1)}</span> / {layout.nodes.length} steps
        </span>
        <Toggle checked={follow} onChange={onFollow} label="Follow playback" showLabel />
      </div>
    </div>
  )
}
