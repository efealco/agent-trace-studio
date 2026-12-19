import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Compact label/value pair used in toolbars, inspector and analytics. */
export function Stat({
  label,
  value,
  hint,
  className,
  mono = true,
}: {
  label: ReactNode
  value: ReactNode
  hint?: ReactNode
  className?: string
  mono?: boolean
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className="text-[10.5px] font-medium tracking-wider text-subtle uppercase">
        {label}
      </span>
      <span
        className={cn(
          'truncate text-sm font-medium text-fg tabular-nums',
          mono && 'font-mono text-[13px]',
        )}
      >
        {value}
      </span>
      {hint && <span className="text-[11px] text-subtle">{hint}</span>}
    </div>
  )
}
