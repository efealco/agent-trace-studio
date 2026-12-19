import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ListTree, Play, Search, X } from 'lucide-react'
import { usePlaybackStore, useVisibleSteps } from '@/core/playback/store'
import { STEP_KINDS, type StepKind } from '@/core/trace/schema'
import { listAgents, stepDepths } from '@/core/trace/utils'
import { Button, EmptyState, ScrollArea, STEP_KIND_META, Toggle, formatNumber } from '@/design'
import { cn } from '@/lib/cn'
import { StepRow } from './StepRow'

type KindFilter = 'all' | 'messages' | 'tools' | 'errors'
const FILTERS: Record<KindFilter, { label: string; kinds: readonly StepKind[] }> = {
  all: { label: 'All', kinds: STEP_KINDS },
  messages: { label: 'Messages', kinds: ['user', 'assistant', 'thinking'] },
  tools: { label: 'Tools', kinds: ['tool_call', 'tool_result'] },
  errors: { label: 'Errors', kinds: ['error'] },
}

export default function ListView() {
  const timeline = usePlaybackStore((s) => s.timeline)
  const cursor = usePlaybackStore((s) => s.cursor)
  const followCursor = usePlaybackStore((s) => s.followCursor)
  const setFollowCursor = usePlaybackStore((s) => s.setFollowCursor)
  const play = usePlaybackStore((s) => s.play)
  const visible = useVisibleSteps()
  const [filter, setFilter] = useState<KindFilter>('all')
  const [query, setQuery] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const reduceMotion = useReducedMotion()

  const depths = useMemo(
    () => (timeline ? stepDepths(timeline.steps) : new Map<string, number>()),
    [timeline],
  )
  const multiAgent = useMemo(
    () => (timeline ? listAgents(timeline.trace).length > 1 : false),
    [timeline],
  )

  const rows = useMemo(() => {
    const kinds = new Set(FILTERS[filter].kinds)
    const q = query.trim().toLowerCase()
    return visible.filter((s) => {
      const isErr = s.kind === 'error' || s.tool?.isError
      if (filter === 'errors' ? !isErr : !kinds.has(s.kind)) return false
      if (!q) return true
      return [
        s.content,
        s.tool?.name,
        s.agent,
        JSON.stringify(s.tool?.input ?? ''),
        JSON.stringify(s.tool?.output ?? ''),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [visible, filter, query])

  const currentId = cursor >= 0 ? timeline?.steps[cursor]?.id : undefined

  // Keep the newest step in view while following playback.
  useEffect(() => {
    if (!followCursor || !currentId) return
    const el = scrollRef.current?.querySelector<HTMLElement>(
      `[data-step-id="${CSS.escape(currentId)}"]`,
    )
    el?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [currentId, followCursor, reduceMotion])

  if (!timeline) {
    return (
      <EmptyState
        icon={<ListTree />}
        title="No trace loaded"
        description="Pick a trace from the sidebar to get started."
      />
    )
  }

  const remaining = timeline.steps.length - visible.length

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <div
          className="flex items-center gap-0.5 rounded-lg border border-line bg-surface-2/60 p-0.5"
          role="group"
          aria-label="Filter steps"
        >
          {(Object.keys(FILTERS) as KindFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'h-6 cursor-pointer rounded-md px-2 text-xs font-medium focus-ring transition-colors',
                filter === f ? 'bg-bg-elevated text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              {FILTERS[f].label}
            </button>
          ))}
        </div>
        <label className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-2 size-3.5 text-subtle"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter steps…"
            aria-label="Filter steps by text"
            className="h-7 w-44 rounded-md border border-line bg-surface-2/60 pr-6 pl-7 text-xs text-fg focus-ring placeholder:text-subtle [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear filter"
              onClick={() => setQuery('')}
              className="absolute right-1.5 cursor-pointer text-subtle hover:text-fg"
            >
              <X className="size-3.5" />
            </button>
          )}
        </label>
        <div className="ml-auto flex items-center gap-4">
          <span className="text-xs text-subtle tabular-nums">
            <span className="text-fg">{formatNumber(visible.length)}</span> /{' '}
            {formatNumber(timeline.steps.length)} steps
          </span>
          <Toggle
            checked={followCursor}
            onChange={setFollowCursor}
            label="Follow playback"
            showLabel
          />
        </div>
      </div>

      <ScrollArea ref={scrollRef} className="flex-1" data-testid="step-list">
        <ol className="relative mx-auto max-w-4xl px-4 py-4" aria-label="Trace steps">
          <AnimatePresence initial={false}>
            {rows.map((step) => (
              <motion.li
                key={step.id}
                data-step-id={step.id}
                initial={reduceMotion ? false : { opacity: 0, y: 10, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              >
                <StepRow
                  step={step}
                  depth={depths.get(step.id) ?? 0}
                  showAgent={multiAgent}
                  isCurrent={step.id === currentId}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>

        {visible.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-sm text-muted">
              Playback is at the start. Press play to watch the run unfold.
            </p>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Play className="size-3.5" />}
              onClick={play}
            >
              Play trace
            </Button>
          </div>
        )}
        {visible.length > 0 && rows.length === 0 && (
          <p className="py-10 text-center text-sm text-muted">No steps match this filter.</p>
        )}
        {remaining > 0 && (
          <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 pb-6 pl-[88px] text-xs text-subtle">
            <span className="flex gap-1" aria-hidden>
              {timeline.steps.slice(visible.length, visible.length + 8).map((s) => (
                <span
                  key={s.id}
                  className={cn('size-1.5 rounded-full opacity-50', STEP_KIND_META[s.kind].solid)}
                />
              ))}
            </span>
            {remaining} upcoming {remaining === 1 ? 'step' : 'steps'}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}
