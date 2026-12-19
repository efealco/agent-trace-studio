import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Braces, ChevronRight, MousePointerClick } from 'lucide-react'
import type { Json, Step } from '@/core/trace/schema'
import { pairToolSteps, stepTitle, totalTokens } from '@/core/trace/utils'
import { costForStep, getModelPrice, uncachedCost } from '@/core/pricing/cost'
import { usePlaybackStore, useSelectedStep } from '@/core/playback/store'
import {
  Badge,
  EmptyState,
  JsonView,
  KindBadge,
  KindIcon,
  Markdown,
  ScrollArea,
  Stat,
  Tabs,
  formatClock,
  formatCost,
  formatDuration,
  formatNumber,
} from '@/design'
import { cn } from '@/lib/cn'
import { CopyButton } from './CopyButton'

export function Inspector() {
  const step = useSelectedStep()
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="inspector">
      <AnimatePresence mode="wait" initial={false}>
        {step ? (
          <motion.div
            key={step.id}
            className="flex min-h-0 flex-1 flex-col"
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.08 } }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            <StepDetails step={step} />
          </motion.div>
        ) : (
          <motion.div
            key="empty"
            className="flex-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <EmptyState
              icon={<MousePointerClick />}
              title="Nothing selected"
              description="Select a step in any view, or press play. The inspector shows its content, timing, tokens and cost."
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function StepDetails({ step }: { step: Step }) {
  const trace = usePlaybackStore((s) => s.trace)
  const timeline = usePlaybackStore((s) => s.timeline)
  const selectStep = usePlaybackStore((s) => s.selectStep)
  const [tab, setTab] = useState<'content' | 'raw'>('content')

  const model = step.model ?? trace?.model
  const cost = costForStep(step, trace?.model)
  const savings = step.usage ? uncachedCost(step.usage, model) - cost.total : 0
  const index = timeline?.indexById.get(step.id) ?? -1

  const related = useMemo(() => {
    if (!timeline) return { pair: undefined, parents: [] as Step[] }
    const steps = timeline.steps
    const byId = new Map(steps.map((s) => [s.id, s]))
    let pair: Step | undefined
    if (step.kind === 'tool_call') pair = pairToolSteps(steps).get(step.id)
    if (step.kind === 'tool_result' && step.tool?.callId) {
      pair = steps.find((s) => s.kind === 'tool_call' && s.tool?.callId === step.tool?.callId)
    }
    const parents: Step[] = []
    let p = step.parentId ? byId.get(step.parentId) : undefined
    while (p && parents.length < 8) {
      parents.unshift(p)
      p = p.parentId ? byId.get(p.parentId) : undefined
    }
    return { pair, parents }
  }, [timeline, step])

  return (
    <>
      <header className="shrink-0 border-b border-line px-4 pt-4 pb-3">
        {related.parents.length > 0 && (
          <nav
            aria-label="Step ancestry"
            className="mb-2 flex flex-wrap items-center gap-1 text-[11px] text-subtle"
          >
            {related.parents.map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => selectStep(p.id)}
                  className="cursor-pointer rounded focus-ring hover:text-fg"
                >
                  {stepTitle(p)}
                </button>
                <ChevronRight className="size-3" aria-hidden />
              </span>
            ))}
          </nav>
        )}
        <div className="flex items-start gap-3">
          <KindIcon step={step} size="lg" />
          <div className="min-w-0 flex-1">
            <h2
              className={cn(
                'truncate text-[15px] font-semibold text-fg',
                step.tool && 'font-mono text-[14px]',
              )}
            >
              {stepTitle(step)}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <KindBadge step={step} />
              <Badge>{step.agent}</Badge>
              {model && (step.usage || step.kind === 'assistant' || step.kind === 'thinking') && (
                <Badge tone="accent">{getModelPrice(model)?.label ?? model}</Badge>
              )}
            </div>
          </div>
          <CopyButton text={JSON.stringify(step, null, 2)} label="Copy step JSON" />
        </div>
      </header>

      <ScrollArea className="flex-1">
        <div className="grid grid-cols-3 gap-x-3 gap-y-3 border-b border-line px-4 py-3.5">
          <Stat label="Start" value={formatClock(step.startMs)} />
          <Stat label="Duration" value={step.durationMs ? formatDuration(step.durationMs) : '—'} />
          <Stat
            label="Step"
            value={index >= 0 && timeline ? `${index + 1} / ${timeline.steps.length}` : '—'}
          />
          {step.usage && (
            <>
              <Stat label="Input" value={formatNumber(step.usage.inputTokens)} />
              <Stat label="Output" value={formatNumber(step.usage.outputTokens)} />
              <Stat label="Total tok" value={formatNumber(totalTokens(step.usage))} />
              <Stat label="Cache read" value={formatNumber(step.usage.cacheReadTokens)} />
              <Stat label="Cache write" value={formatNumber(step.usage.cacheWriteTokens)} />
              <Stat
                label="Cost"
                value={
                  <span className="text-accent-gradient font-semibold">
                    {formatCost(cost.total)}
                  </span>
                }
                hint={savings > 0.00005 ? `saved ${formatCost(savings)} via cache` : undefined}
              />
            </>
          )}
        </div>

        <div className="flex items-center justify-between px-4 pt-3">
          <Tabs
            size="sm"
            label="Inspector view"
            value={tab}
            onChange={setTab}
            items={[
              { id: 'content', label: 'Content' },
              { id: 'raw', label: 'Raw', icon: <Braces /> },
            ]}
          />
        </div>

        <div className="px-4 py-3">
          {tab === 'raw' ? (
            <JsonView value={step} defaultExpandDepth={3} name="step" />
          ) : (
            <StepContent step={step} />
          )}
        </div>

        {related.pair && (
          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={() => selectStep(related.pair!.id)}
              className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 text-left focus-ring transition-colors hover:border-line-strong hover:bg-surface-hover"
            >
              <KindIcon step={related.pair} size="sm" />
              <span className="flex-1 text-xs text-muted">
                {step.kind === 'tool_call' ? 'Jump to result' : 'Jump to call'}
                <span className="ml-1.5 font-mono text-fg">{related.pair.tool?.name}</span>
                {related.pair.durationMs > 0 && (
                  <span className="ml-1.5 text-subtle">
                    · {formatDuration(related.pair.durationMs)}
                  </span>
                )}
              </span>
              <ArrowRight className="size-3.5 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg" />
            </button>
          </div>
        )}
      </ScrollArea>
    </>
  )
}

function Section({
  title,
  actions,
  children,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mb-4 last:mb-0">
      <div className="mb-1.5 flex items-center justify-between">
        <h3 className="text-[10.5px] font-semibold tracking-wider text-subtle uppercase">
          {title}
        </h3>
        {actions}
      </div>
      {children}
    </section>
  )
}

function looksLikeMarkdown(text: string): boolean {
  return /(^|\n)(#{1,3} |\||- |\d+\. |\*\*)/.test(text)
}

function JsonOrText({ value }: { value: Json | undefined }) {
  if (value === undefined) return <p className="text-xs text-subtle italic">No data</p>
  if (typeof value === 'string') {
    return looksLikeMarkdown(value) ? (
      <div className="rounded-lg border border-line bg-surface-2/50 p-3">
        <Markdown>{value}</Markdown>
      </div>
    ) : (
      <pre className="max-h-[420px] overflow-auto rounded-lg border border-line bg-surface-2/50 p-3 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-fg/90">
        {value}
      </pre>
    )
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface-2/50 p-3 pl-5">
      <JsonView value={value} />
    </div>
  )
}

function StepContent({ step }: { step: Step }) {
  if (step.tool) {
    const asText = (v: Json | undefined) =>
      typeof v === 'string' ? v : JSON.stringify(v ?? null, null, 2)
    return (
      <>
        {step.kind === 'tool_call' && (
          <Section
            title="Input"
            actions={<CopyButton text={asText(step.tool.input)} label="Copy input" />}
          >
            <JsonOrText value={step.tool.input} />
          </Section>
        )}
        {(step.kind === 'tool_result' || step.tool.output !== undefined) && (
          <Section
            title={step.tool.isError ? 'Output (error)' : 'Output'}
            actions={<CopyButton text={asText(step.tool.output)} label="Copy output" />}
          >
            <div className={cn(step.tool.isError && '[&>*]:border-kind-error/40')}>
              <JsonOrText value={step.tool.output} />
            </div>
          </Section>
        )}
        {step.content && (
          <Section title="Note">
            <Markdown>{step.content}</Markdown>
          </Section>
        )}
      </>
    )
  }
  if (!step.content) return <p className="text-xs text-subtle italic">This step has no content.</p>
  return (
    <Section
      title={step.kind === 'thinking' ? 'Thinking summary' : 'Content'}
      actions={<CopyButton text={step.content} label="Copy content" />}
    >
      <div
        className={cn(
          step.kind === 'thinking' && 'border-l-2 border-kind-thinking/40 pl-3 italic',
          step.kind === 'error' && 'rounded-lg border border-kind-error/30 bg-kind-error/8 p-3',
        )}
      >
        <Markdown>{step.content}</Markdown>
      </div>
    </Section>
  )
}
