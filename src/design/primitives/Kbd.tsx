import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'
import { formatShortcut } from '../shortcut'

export interface KbdProps extends HTMLAttributes<HTMLElement> {
  /** A combo such as "mod+k". Alternatively pass children. */
  combo?: string
}

export function Kbd({ combo, className, children, ...props }: KbdProps) {
  const keys = combo ? formatShortcut(combo) : [children]
  return (
    <span className="inline-flex items-center gap-0.5">
      {keys.map((k, i) => (
        <kbd
          key={i}
          className={cn(
            'inline-flex h-5 min-w-5 items-center justify-center rounded border border-line-strong bg-surface-2 px-1 font-sans text-[10.5px] leading-none font-medium text-muted shadow-[0_1px_0_0_var(--line-strong)]',
            className,
          )}
          {...props}
        >
          {k}
        </kbd>
      ))}
    </span>
  )
}
