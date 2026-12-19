import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Glassy surface with a fine border. Use for floating and grouped content. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-xl glass shadow-elevated', className)} {...props} />
}

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode
  icon?: ReactNode
  actions?: ReactNode
  /** Remove body padding (e.g. for lists or scroll areas). */
  flush?: boolean
}

/** A titled section: header with optional icon/actions and a body. */
export function Panel({ title, icon, actions, flush, className, children, ...props }: PanelProps) {
  return (
    <section className={cn('flex min-h-0 flex-col rounded-xl glass', className)} {...props}>
      {(title || actions) && (
        <header className="flex h-10 shrink-0 items-center gap-2 border-b border-line px-3.5">
          {icon && <span className="text-subtle [&_svg]:size-3.5">{icon}</span>}
          {title && (
            <h2 className="text-xs font-semibold tracking-wide text-muted uppercase">{title}</h2>
          )}
          <div className="ml-auto flex items-center gap-1">{actions}</div>
        </header>
      )}
      <div className={cn('min-h-0 flex-1', !flush && 'p-3.5')}>{children}</div>
    </section>
  )
}
