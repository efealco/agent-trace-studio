import { memo } from 'react'
import type { Step } from '@/core/trace/schema'
import { stepSummary, stepTitle, totalTokens } from '@/core/trace/utils'
import { costForStep } from '@/core/pricing/cost'
import { usePlaybackStore } from '@/core/playback/store'
import {
  KindIcon,
  formatClock,
  formatCost,
  formatDuration,
  formatNumber,
  stepKindMeta,
} from '@/design'
import { cn } from '@/lib/cn'

interface StepRowProps {
  step: Step
  depth: number
  showAgent: boolean
  isCurrent: boolean
}

export const StepRow = memo(function StepRow({ step, depth, showAgent, isCurrent }: StepRowProps) {
  const selected = usePlaybackStore((s) => s.selectedStepId === step.id)
  const hovered = usePlaybackStore((s) => s.hoveredStepId === step.id)
  const inFlight = usePlaybackStore(
    (s) =>
      s.timeMs < step.startMs + step.durationMs && s.timeMs >= step.startMs && step.durationMs > 0,
  )
  const model = usePlaybackStore((s) => s.trace?.model)
  const selectStep = usePlaybackStore((s) => s.selectStep)
  const hoverStep = usePlaybackStore((s) => s.hoverStep)
  const meta = stepKindMeta(step)
  const tokens = step.usage ? totalTokens(step.usage) : 0
  const cost = step.usage ? costForStep(step, model).total : 0
  const summary = stepSummary(step, 220)
  const isSubagentEdge = step.kind === 'subagent_start' || step.kind === 'subagent_end'

  return (
    <div className="group relative flex gap-3">
      <time
        className="w-14 shrink-0 pt-2.5 text-right font-mono text-[11px] text-subtle tabular-nums"
        dateTime={`PT${step.startMs / 1000}S`}
      >
        {formatClock(step.startMs)}
      </time>
      <div className="relative flex w-4 shrink-0 justify-center" aria-hidden>
        <span className="absolute top-0 bottom-0 w-px bg-line" />
        <span
          className={cn(
            'relative mt-3.5 size-2 rounded-full ring-4 ring-bg',
            meta.solid,
            inFlight && 'animate-pulse-ring',
            meta.text,
          )}
        />
      </div>
      {depth > 0 && <span className="shrink-0" style={{ width: depth * 20 }} aria-hidden />}
      <button
        type="button"
        onClick={() => selectStep(step.id, { seek: false })}
        onPointerEnter={() => hoverStep(step.id)}
        onPointerLeave={() => hoverStep(null)}
        aria-current={isCurrent ? 'step' : undefined}
        aria-label={`${meta.label}: ${stepTitle(step)}`}
        className={cn(
          'mb-1.5 flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-left focus-ring transition-[background-color,border-color,box-shadow] duration-150',
          isSubagentEdge ? 'border-dashed' : '',
          selected
            ? cn('bg-surface-hover ring-1 shadow-elevated', meta.border, meta.ring)
            : hovered
              ? 'border-line-strong bg-surface-2'
              : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2',
        )}
      >
        <KindIcon step={step} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'truncate text-[13px] font-medium',
                step.kind === 'tool_call' || step.kind === 'tool_result'
                  ? 'font-mono text-[12.5px]'
                  : '',
                meta.text,
              )}
            >
              {stepTitle(step)}
            </span>
            {showAgent && (
              <span className="truncate rounded-md border border-line bg-surface-2 px-1.5 py-px text-[10.5px] font-medium text-muted">
                {step.agent}
              </span>
            )}
            {inFlight && <span className="text-[10.5px] font-medium text-accent">running…</span>}
          </div>
          {summary && (
            <p
              className={cn(
                'mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted',
                (step.kind === 'tool_call' || step.kind === 'tool_result') &&
                  'font-mono text-[11.5px]',
              )}
            >
              {summary}
            </p>
          )}
        </div>
        <div className="hidden shrink-0 flex-col items-end gap-0.5 pt-0.5 font-mono text-[11px] text-subtle tabular-nums sm:flex">
          {step.durationMs > 0 && <span>{formatDuration(step.durationMs)}</span>}
          {tokens > 0 && <span>{formatNumber(tokens, { compact: true })} tok</span>}
          {cost > 0 && <span className="text-muted">{formatCost(cost)}</span>}
        </div>
      </button>
    </div>
  )
})
