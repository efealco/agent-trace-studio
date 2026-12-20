import { memo } from 'react'
import { Handle, Position, useViewport, type Node, type NodeProps } from '@xyflow/react'
import { CheckCircle2, GitBranch, Loader2 } from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import { stepSummary, stepTitle } from '@/core/trace/utils'
import {
  agentColor,
  formatClock,
  formatCost,
  formatDuration,
  formatNumber,
  stepKindMeta,
} from '@/design'
import { cn } from '@/lib/cn'
import { useGraphContext } from './context'
import type { LaneLayout, NodeLayout, RegionLayout } from './layout'

/* ------------------------------------------------------------- types */

export interface StepNodeData extends Record<string, unknown> {
  layout: NodeLayout
  tokens: number
  cost: number
  agentIndex: number
}
export interface RegionNodeData extends Record<string, unknown> {
  region: RegionLayout
  tokens: number
  cost: number
  durationMs: number
  model?: string
}
export interface LaneNodeData extends Record<string, unknown> {
  lane: LaneLayout
}

export type StepFlowNode = Node<StepNodeData, 'step'>
export type RegionFlowNode = Node<RegionNodeData, 'region'>
export type LaneFlowNode = Node<LaneNodeData, 'lane'>
export type GraphFlowNode = StepFlowNode | RegionFlowNode | LaneFlowNode

/* ---------------------------------------------------------- step node */

function useHoverState(id: string): 'self' | 'related' | undefined {
  const { layout } = useGraphContext()
  return usePlaybackStore((s) => {
    const h = s.hoveredStepId
    if (!h) return undefined
    if (h === id) return 'self'
    return layout.related.get(h)?.has(id) ? 'related' : undefined
  })
}

function Progress({ start, duration }: { start: number; duration: number }) {
  const p = usePlaybackStore((s) => Math.min(1, Math.max(0, (s.timeMs - start) / duration)))
  return (
    <span className="g-progress" aria-hidden>
      <span style={{ transform: `scaleX(${p})` }} />
    </span>
  )
}

export const StepNode = memo(function StepNode({ data }: NodeProps<StepFlowNode>) {
  const { layout: n, tokens, cost, agentIndex } = data
  const { step, index } = n
  const end = step.startMs + step.durationMs
  const state = usePlaybackStore((s) =>
    s.cursor < index ? 'future' : s.cursor === index ? 'current' : 'past',
  )
  const running = usePlaybackStore(
    (s) => step.durationMs > 0 && s.timeMs >= step.startMs && s.timeMs < end,
  )
  const selected = usePlaybackStore((s) => s.selectedStepId === step.id)
  const hl = useHoverState(step.id)
  const meta = stepKindMeta(step)
  const Icon = meta.icon
  const gate = step.kind === 'subagent_start' || step.kind === 'subagent_end'
  const isError = step.kind === 'error' || !!step.tool?.isError
  const isTool = step.kind === 'tool_call' || step.kind === 'tool_result'
  const summary = stepSummary(step, 90)

  return (
    <div
      id={`gnode-${step.id}`}
      className="g-node"
      data-state={state}
      data-running={running || undefined}
      data-selected={selected || undefined}
      data-hl={hl}
      data-gate={gate || undefined}
      data-error={isError || undefined}
      data-testid="graph-node"
      data-step-id={step.id}
      style={{ ['--k' as string]: meta.cssVar }}
      role="button"
      aria-label={`${meta.label}: ${stepTitle(step)}, ${step.agent}`}
      aria-current={state === 'current' ? 'step' : undefined}
      aria-pressed={selected}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle type="source" position={Position.Right} isConnectable={false} />
      {state === 'current' && <span className="g-ping" key={index} aria-hidden />}

      {gate ? (
        <div className="flex h-full items-center gap-2.5 px-4">
          <span
            className={cn(
              'flex size-8 shrink-0 items-center justify-center rounded-full border',
              meta.bg,
              meta.border,
              meta.text,
            )}
          >
            <Icon className="size-4" strokeWidth={2.2} />
          </span>
          <div className="min-w-0">
            <div className={cn('truncate text-[12.5px] font-semibold', meta.text)}>
              {step.kind === 'subagent_start' ? 'Spawn' : 'Join'}
            </div>
            <div className="truncate text-[11px] text-muted">{step.agent}</div>
            <div className="font-mono text-[10px] text-subtle tabular-nums">
              {formatClock(step.startMs)}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex h-full flex-col justify-between py-2.5 pr-3 pl-3.5">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                'flex size-6 shrink-0 items-center justify-center rounded-md border',
                meta.bg,
                meta.border,
                meta.text,
              )}
            >
              <Icon className="size-3.5" strokeWidth={2.2} />
            </span>
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-[13px] leading-tight font-semibold',
                isTool && 'font-mono text-[12.5px]',
                meta.text,
              )}
            >
              {stepTitle(step)}
            </span>
            <span className="shrink-0 font-mono text-[10px] text-subtle tabular-nums">
              {formatClock(step.startMs)}
            </span>
          </div>
          <p
            className={cn(
              'truncate text-[11.5px] leading-snug text-muted',
              isTool && 'font-mono text-[10.5px]',
            )}
          >
            {summary || <span className="text-subtle italic">no content</span>}
          </p>
          <div className="flex min-w-0 items-center gap-2 font-mono text-[10.5px] text-subtle tabular-nums">
            <span className="flex min-w-0 items-center gap-1 font-sans text-[10.5px] font-medium">
              <span
                className="size-1.5 shrink-0 rounded-full"
                style={{ background: agentColor(agentIndex) }}
              />
              <span className="truncate">{step.agent}</span>
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              {running ? (
                <span className="flex items-center gap-1 font-sans text-accent">
                  <Loader2 className="size-3 animate-spin" />
                  running
                </span>
              ) : (
                step.durationMs > 0 && <span>{formatDuration(step.durationMs)}</span>
              )}
              {tokens > 0 && <span>{formatNumber(tokens, { compact: true })} tok</span>}
              {cost > 0 && <span className="text-muted">{formatCost(cost)}</span>}
            </span>
          </div>
          {running && <Progress start={step.startMs} duration={step.durationMs} />}
        </div>
      )}
    </div>
  )
})

/* -------------------------------------------------------- region node */

export const RegionNode = memo(function RegionNode({ data }: NodeProps<RegionFlowNode>) {
  const { region, tokens, cost, durationMs } = data
  const { layout, canvasWidth } = useGraphContext()
  const vp = useViewport()
  // Keep the label inside the visible area when the region's right edge is off-screen.
  const overflow = (region.x + region.width) * vp.zoom + vp.x - (canvasWidth - 12)
  const shift = Math.min(Math.max(0, overflow / vp.zoom), Math.max(0, region.width - 360))
  const state = usePlaybackStore((s) =>
    s.cursor < region.startIndex
      ? 'future'
      : region.endIndex < 0 || s.cursor < region.endIndex
        ? 'running'
        : 'done',
  )
  const hl = usePlaybackStore((s) => {
    const h = s.hoveredStepId
    if (!h) return false
    return layout.nodeById.get(h)?.regionId === region.id || h === region.spawnId
  })
  return (
    <div className="g-region" data-state={state} data-hl={hl || undefined}>
      <div className="g-region-label" style={{ transform: `translate3d(${-shift}px,0,0)` }}>
        <GitBranch className="size-3.5 shrink-0 text-kind-subagent" strokeWidth={2.2} />
        <span className="font-mono text-[10.5px] text-subtle tabular-nums">
          {region.stepIds.length} steps · {formatDuration(durationMs)}
          {tokens > 0 && ` · ${formatNumber(tokens, { compact: true })} tok`}
          {cost > 0 && ` · ${formatCost(cost)}`}
        </span>
        {state === 'running' && (
          <span className="flex items-center gap-1 font-medium text-kind-subagent">
            <Loader2 className="size-3 animate-spin" /> working
          </span>
        )}
        {state === 'done' && (
          <span className="flex items-center gap-1 text-kind-tool_result">
            <CheckCircle2 className="size-3" /> done
          </span>
        )}
      </div>
    </div>
  )
})

/* ---------------------------------------------------------- lane node */

export const LaneNode = memo(function LaneNode({ data }: NodeProps<LaneFlowNode>) {
  return <div className="g-lane" data-alt={data.lane.index % 2 === 1} />
})
