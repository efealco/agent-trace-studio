import { AnimatePresence, motion } from 'motion/react'
import { Route } from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import type { Step } from '@/core/trace/schema'
import { stepTitle } from '@/core/trace/utils'
import { STEP_KIND_META, formatDuration, formatPercent, formatShortcut } from '@/design'
import type { CriticalPath } from './criticalPath'
import { agentSequence } from './stats'

const KINDS = [
  ['user', STEP_KIND_META.user],
  ['assistant', STEP_KIND_META.assistant],
  ['thinking', STEP_KIND_META.thinking],
  ['tool_call', STEP_KIND_META.tool_call],
  ['tool_result', STEP_KIND_META.tool_result],
  ['error', STEP_KIND_META.error],
  ['subagent', { ...STEP_KIND_META.subagent_start, label: 'Subagent' }],
] as const

export function Legend({
  critical,
  showCritical,
  byId,
}: {
  critical: CriticalPath
  showCritical: boolean
  byId: ReadonlyMap<string, Step>
}) {
  const pathSteps = critical.ids.map((id) => byId.get(id)).filter((s): s is Step => !!s)
  const bottleneck = pathSteps.reduce<Step | undefined>(
    (best, s) => (!best || s.durationMs > best.durationMs ? s : best),
    undefined,
  )
  const route = agentSequence(pathSteps.map((s) => s.agent))

  return (
    <div className="shrink-0 border-t border-line bg-bg/50">
      <AnimatePresence initial={false}>
        {showCritical && (
          <motion.div
            key="cp"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="border-b border-line px-4 py-2.5" data-testid="critical-path-legend">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="flex items-center gap-2 text-xs font-medium text-fg">
                  <span className="flex size-5 items-center justify-center rounded-md bg-accent/15 text-accent">
                    <Route className="size-3" aria-hidden />
                  </span>
                  Critical path
                  <span className="font-mono text-[11px] font-normal text-muted tabular-nums">
                    {pathSteps.length} steps · {formatDuration(critical.wallMs)}
                  </span>
                </div>
                {bottleneck && (
                  <button
                    type="button"
                    onClick={() => usePlaybackStore.getState().selectStep(bottleneck.id)}
                    className="ml-auto cursor-pointer rounded-md border border-accent/30 bg-accent/10 px-2 py-0.5 text-left text-xs text-fg focus-ring hover:bg-accent/15"
                  >
                    <span className="text-muted">Biggest bottleneck: </span>
                    <span className="font-mono">{stepTitle(bottleneck)}</span>{' '}
                    <span className="text-muted tabular-nums">
                      {formatDuration(bottleneck.durationMs)}
                    </span>
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                The chain of dependent steps that decided when the run finished: each step waits for
                the previous one in its agent, a tool result for its call, an orchestrator for its
                subagents. Steps on it are busy{' '}
                {formatPercent(critical.activeMs / (critical.wallMs || 1))} of the wall time;
                speeding up anything off the path won&apos;t finish the run sooner.
                {route.length > 1 && (
                  <>
                    {' '}
                    Route: <span className="text-fg">{route.join(' → ')}</span>.
                  </>
                )}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-[11px] text-subtle">
        <ul className="flex flex-wrap items-center gap-x-3 gap-y-1" aria-label="Legend">
          {KINDS.map(([key, meta]) => (
            <li key={key} className="flex items-center gap-1.5">
              <span className={`h-2 w-3 rounded-[3px] ${meta.solid}`} aria-hidden />
              {meta.label}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <svg width="10" height="10" aria-hidden>
              <path d="M5,0 L10,5 L5,10 L0,5 Z" fill="var(--subtle)" />
            </svg>
            Instant event
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="16" height="8" aria-hidden>
              <path d="M0,4 C6,4 10,4 16,4" stroke="var(--kind-tool_result)" strokeWidth="1.2" />
            </svg>
            Call → result
          </li>
        </ul>
        <span className="ml-auto hidden lg:inline">
          {formatShortcut('mod')[0]}+scroll or pinch to zoom · drag to pan · drag the axis to seek
        </span>
      </div>
    </div>
  )
}
