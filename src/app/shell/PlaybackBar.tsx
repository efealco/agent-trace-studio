import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import { nextSpeed } from '@/core/playback/engine'
import { IconButton, Tooltip, formatClock, formatCost, formatNumber } from '@/design'
import { cn } from '@/lib/cn'
import { Scrubber } from './Scrubber'

export function PlaybackBar() {
  const playing = usePlaybackStore((s) => s.playing)
  const ended = usePlaybackStore((s) => s.ended)
  const timeMs = usePlaybackStore((s) => s.timeMs)
  const durationMs = usePlaybackStore((s) => s.durationMs)
  const speed = usePlaybackStore((s) => s.speed)
  const totals = usePlaybackStore((s) => s.totals)
  const hasTrace = usePlaybackStore((s) => (s.timeline?.steps.length ?? 0) > 0)
  const { toggle, stepBack, stepForward, setSpeed } = usePlaybackStore.getState()

  return (
    <footer
      aria-label="Playback controls"
      className="relative z-20 flex h-15 shrink-0 items-center gap-3 border-t border-line bg-bg/70 px-3 backdrop-blur-xl"
    >
      <div className="flex items-center gap-1">
        <IconButton
          label="Previous step"
          shortcut="arrowleft"
          icon={<SkipBack />}
          onClick={stepBack}
          disabled={!hasTrace}
        />
        <IconButton
          variant="primary"
          size="md"
          className="size-10 rounded-full [&_svg]:size-4.5"
          label={playing ? 'Pause' : ended ? 'Replay' : 'Play'}
          shortcut="space"
          icon={
            playing ? (
              <Pause fill="currentColor" />
            ) : ended ? (
              <RotateCcw />
            ) : (
              <Play fill="currentColor" className="translate-x-px" />
            )
          }
          onClick={toggle}
          disabled={!hasTrace}
          data-testid="play-button"
        />
        <IconButton
          label="Next step"
          shortcut="arrowright"
          icon={<SkipForward />}
          onClick={stepForward}
          disabled={!hasTrace}
        />
      </div>

      <div
        className="shrink-0 text-center font-mono text-[12px] whitespace-nowrap text-muted tabular-nums"
        aria-live="off"
      >
        <span className="text-fg">{formatClock(timeMs)}</span>
        <span className="text-subtle"> / {formatClock(durationMs)}</span>
      </div>

      <Scrubber />

      <Tooltip content="Playback speed" shortcut="]">
        <button
          type="button"
          aria-label={`Playback speed ${speed}x`}
          onClick={() => setSpeed(speed >= 8 ? 0.5 : nextSpeed(speed, 1))}
          className="h-7 w-12 shrink-0 cursor-pointer rounded-md border border-line bg-surface-2/60 font-mono text-[12px] font-medium text-fg tabular-nums focus-ring transition-colors hover:border-line-strong hover:bg-surface-hover"
        >
          {speed}×
        </button>
      </Tooltip>

      <dl
        className="hidden shrink-0 items-center gap-4 border-l border-line pl-4 lg:flex"
        aria-label="Running totals"
      >
        <Metric label="Steps" value={formatNumber(totals.steps)} />
        <Metric label="Tokens" value={formatNumber(totals.tokens, { compact: true })} />
        <Metric label="Cost" value={formatCost(totals.cost.total)} accent />
        {totals.errors > 0 && <Metric label="Errors" value={String(totals.errors)} danger />}
      </dl>
    </footer>
  )
}

function Metric({
  label,
  value,
  accent,
  danger,
}: {
  label: string
  value: string
  accent?: boolean
  danger?: boolean
}) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <dt className="text-[10px] font-medium tracking-wider text-subtle uppercase">{label}</dt>
      <dd
        className={cn(
          'min-w-12 text-right font-mono text-[13px] font-medium text-fg tabular-nums',
          accent && 'text-accent-gradient',
          danger && 'text-kind-error',
        )}
      >
        {value}
      </dd>
    </div>
  )
}
