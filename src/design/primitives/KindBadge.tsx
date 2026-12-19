import type { Step } from '@/core/trace/schema'
import { cn } from '@/lib/cn'
import { stepKindMeta } from '../tokens'

/** Colored icon tile for a step kind. */
export function KindIcon({
  step,
  size = 'md',
  className,
}: {
  step: Pick<Step, 'kind' | 'tool'>
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const meta = stepKindMeta(step)
  const Icon = meta.icon
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md border',
        meta.bg,
        meta.border,
        meta.text,
        size === 'sm' && 'size-5 [&_svg]:size-3',
        size === 'md' && 'size-6.5 [&_svg]:size-3.5',
        size === 'lg' && 'size-9 rounded-lg [&_svg]:size-4.5',
        className,
      )}
      aria-hidden
    >
      <Icon strokeWidth={2.2} />
    </span>
  )
}

/** Pill with kind label, colored by the step-kind system. */
export function KindBadge({
  step,
  className,
}: {
  step: Pick<Step, 'kind' | 'tool'>
  className?: string
}) {
  const meta = stepKindMeta(step)
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1.5 rounded-full border px-2 text-[11px] font-medium whitespace-nowrap',
        meta.bg,
        meta.border,
        meta.text,
        className,
      )}
    >
      <span className={cn('size-1.5 rounded-full', meta.solid)} />
      {meta.label}
    </span>
  )
}
