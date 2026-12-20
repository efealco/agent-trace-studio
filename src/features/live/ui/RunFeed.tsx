import { memo, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Check, ChevronDown, Loader2, User, X } from 'lucide-react'
import type { Step, Trace } from '@/core/trace/schema'
import { costForUsage } from '@/core/pricing/cost'
import { usePlaybackStore } from '@/core/playback/store'
import {
  JsonView,
  KindIcon,
  Markdown,
  STEP_KIND_META,
  formatCost,
  formatDuration,
  formatNumber,
  spring,
} from '@/design'
import { cn } from '@/lib/cn'

export interface RunFeedProps {
  trace: Trace
  partials: Record<string, string>
  openStepIds: readonly string[]
  runningTools: readonly string[]
}

/** The live transcript: one card per step, tool results folded into their calls. */
export function RunFeed({ trace, partials, openStepIds, runningTools }: RunFeedProps) {
  const open = useMemo(() => new Set(openStepIds), [openStepIds])
  const running = useMemo(() => new Set(runningTools), [runningTools])
  const results = useMemo(() => {
    const m = new Map<string, Step>()
    for (const s of trace.steps)
      if (s.kind === 'tool_result' && s.tool?.callId) m.set(s.tool.callId, s)
    return m
  }, [trace.steps])
  const items = trace.steps.filter((s) => s.kind !== 'tool_result' || !s.parentId)

  return (
    <ol className="flex flex-col gap-3" aria-label="Live run transcript" data-testid="live-feed">
      {items.map((step) => (
        <motion.li
          key={step.id}
          initial={{ opacity: 0, y: 10, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={spring}
        >
          <FeedItem
            step={step}
            model={trace.model}
            streaming={open.has(step.id)}
            partial={partials[step.id]}
            result={step.tool?.callId ? results.get(step.tool.callId) : undefined}
            toolRunning={!!step.tool?.callId && running.has(step.tool.callId)}
          />
        </motion.li>
      ))}
    </ol>
  )
}

interface FeedItemProps {
  step: Step
  model: string
  streaming: boolean
  partial?: string
  result?: Step
  toolRunning: boolean
}

const Caret = () => (
  <span
    aria-hidden
    className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[3px] rounded-full bg-accent motion-safe:animate-pulse"
  />
)

const FeedItem = memo(function FeedItem({
  step,
  model,
  streaming,
  partial,
  result,
  toolRunning,
}: FeedItemProps) {
  const selected = usePlaybackStore((s) => s.selectedStepId === step.id)
  const inStudio = usePlaybackStore((s) => s.timeline?.indexById.has(step.id) ?? false)
  const select = () => {
    if (inStudio) usePlaybackStore.getState().selectStep(step.id, { seek: false })
  }
  const meta = STEP_KIND_META[step.kind]

  if (step.kind === 'user') {
    return (
      <div className="flex items-start gap-3">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-kind-user/35 bg-kind-user/12 text-kind-user [&_svg]:size-3.5">
          <User />
        </span>
        <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-kind-user/20 bg-kind-user/6 px-4 py-2.5 text-[13.5px] leading-relaxed text-fg">
          {step.content}
        </div>
      </div>
    )
  }

  const shell = (children: React.ReactNode, extra?: string) => (
    <div
      role="button"
      tabIndex={0}
      onClick={select}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) select()
      }}
      aria-label={`${meta.label} step`}
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-surface/80 focus-ring transition-[border-color,box-shadow]',
        selected ? cn('ring-1', meta.border, meta.ring) : 'border-line hover:border-line-strong',
        streaming && !selected && 'border-accent/35',
        extra,
      )}
    >
      {streaming && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent motion-safe:animate-shimmer"
          style={{ backgroundSize: '200% 100%' }}
        />
      )}
      {children}
    </div>
  )

  const header = (title: React.ReactNode, right?: React.ReactNode) => (
    <div className="flex items-center gap-2.5 px-3.5 pt-3">
      <KindIcon step={step} size="sm" />
      <span className={cn('text-[12px] font-semibold', meta.text)}>{title}</span>
      <span className="ml-auto flex items-center gap-2 font-mono text-[11px] text-subtle tabular-nums">
        {right}
        {step.durationMs > 0 && <span>{formatDuration(step.durationMs)}</span>}
      </span>
    </div>
  )

  const usageRow = step.usage ? <UsageRow step={step} model={model} /> : null

  if (step.kind === 'thinking') {
    return shell(
      <>
        {header(streaming ? 'Thinking…' : 'Thinking summary')}
        <ThinkingBody text={step.content ?? ''} streaming={streaming} />
        {usageRow}
      </>,
    )
  }

  if (step.kind === 'assistant') {
    return shell(
      <>
        {header('Assistant')}
        <div className="px-3.5 pt-1.5 pb-3 text-[13.5px] leading-relaxed text-fg">
          {/* While streaming, a block-cursor glyph rides at the end of the markdown text. */}
          {step.content ? (
            <Markdown>{streaming ? `${step.content} ▍` : step.content}</Markdown>
          ) : (
            streaming && <Caret />
          )}
        </div>
        {usageRow}
      </>,
    )
  }

  if (step.kind === 'error') {
    return shell(
      <>
        {header('Error')}
        <div className="px-3.5 pt-1.5 pb-3 text-[13px] leading-relaxed text-fg">
          <Markdown>{step.content ?? ''}</Markdown>
        </div>
      </>,
      'border-kind-error/35 bg-kind-error/6',
    )
  }

  if (step.kind === 'tool_call' && step.tool) {
    const failed = result?.tool?.isError
    const status = streaming ? (
      <span className="flex items-center gap-1 text-kind-tool_call">
        <Loader2 className="size-3 motion-safe:animate-spin" /> writing input
      </span>
    ) : toolRunning ? (
      <span className="flex items-center gap-1 text-kind-tool_call">
        <Loader2 className="size-3 motion-safe:animate-spin" /> running
      </span>
    ) : result ? (
      failed ? (
        <span className="flex items-center gap-1 text-kind-error">
          <X className="size-3" /> failed · {formatDuration(result.durationMs)}
        </span>
      ) : (
        <span className="flex items-center gap-1 text-kind-tool_result">
          <Check className="size-3" /> {formatDuration(result.durationMs)}
        </span>
      )
    ) : null
    const input = step.tool.input
    const code =
      step.tool.name === 'run_js' && input && typeof input === 'object' && !Array.isArray(input)
        ? input.code
        : undefined
    return shell(
      <>
        <div className="flex items-center gap-2.5 px-3.5 pt-3">
          <KindIcon step={step} size="sm" />
          <span className="font-mono text-[12.5px] font-semibold text-fg">{step.tool.name}</span>
          <span className="text-[11px] text-subtle">tool call</span>
          <span className="ml-auto font-mono text-[11px] tabular-nums">{status}</span>
        </div>
        <div className="px-3.5 pt-2 pb-3">
          {streaming ? (
            <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-bg/60 p-2.5 font-mono text-[12px] leading-relaxed break-all whitespace-pre-wrap text-muted">
              {partial || ' '}
              <Caret />
            </pre>
          ) : typeof code === 'string' ? (
            <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-bg/60 p-2.5 font-mono text-[12px] leading-relaxed text-fg">
              {code}
            </pre>
          ) : (
            <div className="rounded-lg border border-line bg-bg/60 px-2.5 py-1.5 pl-5">
              <JsonView value={input ?? {}} defaultExpandDepth={2} name="input" />
            </div>
          )}
          {result && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden"
            >
              <ResultBox step={result} />
            </motion.div>
          )}
        </div>
        {usageRow}
      </>,
      failed ? 'border-kind-error/30' : undefined,
    )
  }

  // Orphan results / other kinds: compact fallback.
  return shell(
    <>
      {header(meta.label)}
      <div className="px-3.5 pt-1.5 pb-3 text-[13px] text-muted">{step.content}</div>
    </>,
  )
})

function ResultBox({ step }: { step: Step }) {
  const out = step.tool?.output
  const failed = step.tool?.isError
  return (
    <div
      className={cn(
        'mt-2 rounded-lg border px-2.5 py-2',
        failed
          ? 'border-kind-error/30 bg-kind-error/6'
          : 'border-kind-tool_result/25 bg-kind-tool_result/6',
      )}
    >
      <p
        className={cn(
          'mb-1 text-[10.5px] font-semibold tracking-wider uppercase',
          failed ? 'text-kind-error' : 'text-kind-tool_result',
        )}
      >
        {failed ? 'Error result' : 'Result'}
      </p>
      {typeof out === 'string' ? (
        <pre className="max-h-56 overflow-auto font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-fg">
          {out}
        </pre>
      ) : (
        <div className="max-h-72 overflow-auto pl-4">
          <JsonView value={out ?? null} defaultExpandDepth={3} name="output" />
        </div>
      )}
    </div>
  )
}

function ThinkingBody({ text, streaming }: { text: string; streaming: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const long = text.length > 220
  const clamp = !streaming && long && !expanded
  return (
    <div className="px-3.5 pt-1.5 pb-3">
      <p
        className={cn(
          'text-[13px] leading-relaxed whitespace-pre-wrap text-muted italic',
          clamp && 'line-clamp-2',
        )}
      >
        {text}
        {streaming && <Caret />}
      </p>
      {!streaming && long && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setExpanded((v) => !v)
          }}
          className="mt-1 inline-flex cursor-pointer items-center gap-1 rounded text-[11.5px] text-kind-thinking focus-ring hover:underline"
        >
          <ChevronDown className={cn('size-3 transition-transform', expanded && 'rotate-180')} />
          {expanded ? 'Show less' : 'Show full summary'}
        </button>
      )}
    </div>
  )
}

function UsageRow({ step, model }: { step: Step; model: string }) {
  const u = step.usage!
  const cost = costForUsage(u, step.model ?? model).total
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 bg-surface-2/30 px-3.5 py-1.5 font-mono text-[10.5px] text-subtle tabular-nums">
      <span title="Uncached input tokens">in {formatNumber(u.inputTokens)}</span>
      <span title="Output tokens">out {formatNumber(u.outputTokens)}</span>
      {u.cacheReadTokens > 0 && (
        <span className="text-kind-tool_result" title="Cache read tokens">
          cache read {formatNumber(u.cacheReadTokens)}
        </span>
      )}
      {u.cacheWriteTokens > 0 && (
        <span title="Cache write tokens">cache write {formatNumber(u.cacheWriteTokens)}</span>
      )}
      <span className="ml-auto text-muted">{formatCost(cost)}</span>
    </div>
  )
}
