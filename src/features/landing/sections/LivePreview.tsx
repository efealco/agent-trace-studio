import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { AnimatePresence, motion, useInView } from 'motion/react'
import { ArrowUpRight, Pause, Play } from 'lucide-react'
import type { Trace } from '@/core/trace/schema'
import { buildTimeline, cursorAt, totalsAt } from '@/core/playback/timeline'
import { stepDepths, stepEndMs, stepSummary, stepTitle } from '@/core/trace/utils'
import { Badge, KindIcon, formatClock, formatCost, formatNumber, stepKindMeta } from '@/design'
import { cn } from '@/lib/cn'
import { Reveal } from './Reveal'

/** Wall-clock seconds one full preview run takes, regardless of trace length. */
const RUN_SECONDS = 16
const HOLD_MS = 2600
const MAX_ROWS = 7

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  )
}

/**
 * A scaled-down, self-contained replay of a sample trace. It runs its own
 * clock (it does not touch the studio's playback store), only ticks while on
 * screen, and starts paused at the end of the run under reduced motion.
 */
export function LivePreview({ traces }: { traces: Trace[] }) {
  const [traceId, setTraceId] = useState(traces[0]?.id ?? '')
  const trace = traces.find((t) => t.id === traceId) ?? traces[0]!
  const timeline = useMemo(() => buildTimeline(trace), [trace])
  const depths = useMemo(() => stepDepths(timeline.steps), [timeline])
  const [reduced] = useState(prefersReducedMotion)
  const [playing, setPlaying] = useState(!reduced)
  const [timeMs, setTimeMs] = useState(() => (reduced ? timeline.durationMs : 0))
  const timeRef = useRef(timeMs)
  const holdRef = useRef(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const inView = useInView(rootRef, { amount: 0.2 })

  const selectTrace = (id: string) => {
    const next = traces.find((t) => t.id === id)
    if (!next) return
    setTraceId(id)
    const start = reduced ? buildTimeline(next).durationMs : 0
    timeRef.current = start
    holdRef.current = 0
    setTimeMs(start)
  }

  useEffect(() => {
    if (!playing || !inView) return
    let raf = 0
    let last = performance.now()
    let lastCommit = 0
    const speed = timeline.durationMs / (RUN_SECONDS * 1000)
    const tick = (now: number) => {
      const dt = Math.min(64, now - last)
      last = now
      let t = timeRef.current
      if (t >= timeline.durationMs) {
        holdRef.current += dt
        if (holdRef.current > HOLD_MS) {
          holdRef.current = 0
          t = 0
        }
      } else {
        t = Math.min(timeline.durationMs, t + dt * speed)
      }
      timeRef.current = t
      if (now - lastCommit > 45 || t === 0 || t === timeline.durationMs) {
        lastCommit = now
        setTimeMs(t)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, inView, timeline])

  const cursor = cursorAt(timeline, timeMs)
  const visible = timeline.steps.slice(0, cursor + 1)
  const rows = visible.slice(-MAX_ROWS)
  const totals = totalsAt(timeline, timeMs)
  const progress = timeline.durationMs ? timeMs / timeline.durationMs : 0

  return (
    <section
      aria-labelledby="preview-title"
      id="preview"
      className="scroll-mt-20 px-5 py-24 sm:py-32"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Reveal className="min-w-0">
          <p className="font-mono text-xs font-medium tracking-[0.18em] text-accent uppercase">
            Live preview
          </p>
          <h2
            id="preview-title"
            className="mt-3 text-3xl font-semibold tracking-tight text-balance text-fg sm:text-4xl"
          >
            Watch a run unfold, one step at a time
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted sm:text-lg">
            This is the real playback engine running a bundled sample. Steps appear as they start,
            subagents nest under their spawn call, and the totals tick up with every model turn.
          </p>
          <ul className="mt-6 space-y-2.5 text-sm text-muted">
            {[
              'Per-step latency, tokens and cost, priced per model',
              'Parallel subagents with their own timelines',
              'Errors, retries and rate limits, exactly where they happened',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
          <Link
            to={`/studio?trace=${encodeURIComponent(trace.id)}`}
            className="mt-8 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-accent focus-ring hover:underline"
          >
            Open this run in the studio <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </Reveal>

        <Reveal delay={0.1} className="min-w-0">
          <div
            ref={rootRef}
            className="relative overflow-hidden rounded-2xl border border-line-strong bg-bg-elevated/80 shadow-elevated backdrop-blur-xl"
            data-testid="live-preview"
          >
            {/* window chrome */}
            <div className="flex h-10 items-center gap-3 border-b border-line px-3.5">
              <span className="flex gap-1.5" aria-hidden>
                <span className="size-2.5 rounded-full bg-[#ff5f57]/80" />
                <span className="size-2.5 rounded-full bg-[#febc2e]/80" />
                <span className="size-2.5 rounded-full bg-[#28c840]/80" />
              </span>
              <span className="min-w-0 flex-1 truncate text-center text-xs text-subtle">
                {trace.title}
              </span>
              <Badge tone="warning" className="hidden sm:inline-flex">
                Illustrative sample
              </Badge>
            </div>

            {/* trace switcher + totals */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-line px-3.5 py-2.5">
              <div
                role="group"
                aria-label="Preview sample trace"
                className="flex items-center gap-0.5 rounded-lg border border-line bg-surface-2/60 p-0.5"
              >
                {traces.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={t.id === trace.id}
                    onClick={() => selectTrace(t.id)}
                    className={cn(
                      'h-6 cursor-pointer rounded-md px-2 text-xs font-medium focus-ring transition-colors',
                      t.id === trace.id
                        ? 'bg-bg-elevated text-fg shadow-sm'
                        : 'text-muted hover:text-fg',
                    )}
                  >
                    {t.title.split(':')[0]}
                  </button>
                ))}
              </div>
              <dl className="ml-auto flex items-center gap-4 text-xs tabular-nums">
                {[
                  ['Steps', `${totals.steps}/${timeline.steps.length}`],
                  ['Tokens', formatNumber(totals.tokens, { compact: true })],
                  ['Cost', formatCost(totals.cost.total)],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline gap-1.5">
                    <dt className="text-subtle">{k}</dt>
                    <dd className="font-medium text-fg">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* step list */}
            <ol
              aria-label="Preview steps"
              aria-live="off"
              className="relative flex h-[372px] flex-col justify-end gap-1.5 overflow-hidden px-3 py-3 sm:px-4"
            >
              <div
                className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-bg-elevated to-transparent"
                aria-hidden
              />
              <AnimatePresence initial={false} mode="popLayout">
                {rows.map((step) => {
                  const meta = stepKindMeta(step)
                  const depth = depths.get(step.id) ?? 0
                  const inFlight = step.durationMs > 0 && timeMs < stepEndMs(step)
                  const tokens = step.usage ? step.usage.inputTokens + step.usage.outputTokens : 0
                  return (
                    <motion.li
                      key={step.id}
                      layout="position"
                      initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className="flex items-center gap-2.5"
                      style={{ paddingLeft: depth * 18 }}
                    >
                      <time className="w-11 shrink-0 text-right font-mono text-[10.5px] text-subtle tabular-nums">
                        {formatClock(step.startMs)}
                      </time>
                      <div
                        className={cn(
                          'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg border bg-surface-2/50 px-2.5 py-2',
                          inFlight ? meta.border : 'border-line',
                        )}
                      >
                        <span
                          className={cn(
                            'relative rounded-md',
                            inFlight && cn('animate-pulse-ring', meta.text),
                          )}
                        >
                          <KindIcon step={step} size="sm" />
                        </span>
                        <span className={cn('shrink-0 text-xs font-medium', meta.text)}>
                          {stepTitle(step)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs text-muted">
                          {stepSummary(step, 90)}
                        </span>
                        {tokens > 0 && (
                          <span className="hidden shrink-0 font-mono text-[10.5px] text-subtle tabular-nums sm:inline">
                            {formatNumber(tokens, { compact: true })} tok
                          </span>
                        )}
                      </div>
                    </motion.li>
                  )
                })}
              </AnimatePresence>
            </ol>

            {/* transport */}
            <div className="flex items-center gap-3 border-t border-line px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => {
                  if (!playing && timeRef.current >= timeline.durationMs) {
                    timeRef.current = 0
                    setTimeMs(0)
                  }
                  setPlaying((p) => !p)
                }}
                aria-label={playing ? 'Pause preview' : 'Play preview'}
                className="flex size-8 cursor-pointer items-center justify-center rounded-full bg-accent-gradient text-white focus-ring transition hover:brightness-110"
              >
                {playing ? (
                  <Pause className="size-3.5" fill="currentColor" />
                ) : (
                  <Play className="size-3.5 translate-x-px" fill="currentColor" />
                )}
              </button>
              <div className="relative flex h-8 flex-1 items-center">
                <div
                  className="absolute inset-x-0 h-1.5 overflow-hidden rounded-full bg-line"
                  aria-hidden
                >
                  <div
                    className="h-full rounded-full bg-accent-gradient"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
                <div className="pointer-events-none absolute inset-x-0 flex h-1.5" aria-hidden>
                  {timeline.steps.map((s) => (
                    <span
                      key={s.id}
                      className={cn(
                        'absolute top-[-3px] h-3 w-px opacity-60',
                        stepKindMeta(s).solid,
                      )}
                      style={{ left: `${(s.startMs / Math.max(1, timeline.durationMs)) * 100}%` }}
                    />
                  ))}
                </div>
                <input
                  type="range"
                  min={0}
                  max={timeline.durationMs}
                  step={10}
                  value={Math.round(timeMs)}
                  aria-label="Preview playback position"
                  aria-valuetext={formatClock(timeMs)}
                  onChange={(e) => {
                    const v = Number(e.target.value)
                    timeRef.current = v
                    holdRef.current = 0
                    setTimeMs(v)
                  }}
                  className="relative h-8 w-full cursor-pointer appearance-none bg-transparent focus-ring [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-fg [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-fg [&::-webkit-slider-thumb]:shadow-[0_0_0_4px_color-mix(in_oklch,var(--accent)_35%,transparent)]"
                />
              </div>
              <span className="hidden shrink-0 text-right font-mono text-[11px] whitespace-nowrap text-subtle tabular-nums sm:block">
                {formatClock(timeMs)} / {formatClock(timeline.durationMs)}
              </span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
