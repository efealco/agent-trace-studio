import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'

export interface EmptyStateProps {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  /** Small pill above the title, e.g. "Coming soon". */
  eyebrow?: ReactNode
  className?: string
  children?: ReactNode
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  eyebrow,
  className,
  children,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'relative flex h-full min-h-60 items-center justify-center overflow-hidden p-8',
        className,
      )}
    >
      <div className="bg-grid absolute inset-0 opacity-70" aria-hidden />
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex max-w-md flex-col items-center text-center"
      >
        {icon && (
          <div className="relative mb-5">
            <div
              className="absolute inset-0 rounded-2xl bg-accent-gradient opacity-40 blur-xl"
              aria-hidden
            />
            <div className="relative flex size-14 items-center justify-center rounded-2xl border border-line-strong bg-bg-elevated text-fg shadow-elevated [&_svg]:size-6">
              {icon}
            </div>
          </div>
        )}
        {eyebrow && (
          <span className="mb-3 rounded-full border border-accent/30 bg-accent/10 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-accent uppercase">
            {eyebrow}
          </span>
        )}
        <h3 className="text-lg font-semibold tracking-tight text-fg">{title}</h3>
        {description && <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>}
        {children}
        {action && <div className="mt-6">{action}</div>}
      </motion.div>
    </div>
  )
}
