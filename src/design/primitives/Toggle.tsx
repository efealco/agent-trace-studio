import { useId } from 'react'
import { motion } from 'motion/react'
import { cn } from '@/lib/cn'

export interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  /** Render the label visibly next to the switch. */
  showLabel?: boolean
  className?: string
  disabled?: boolean
}

/** Accessible switch (role="switch"). */
export function Toggle({ checked, onChange, label, showLabel, className, disabled }: ToggleProps) {
  const id = useId()
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={showLabel ? undefined : label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer items-center rounded-full border focus-ring transition-colors disabled:opacity-40',
          checked ? 'border-transparent bg-accent' : 'border-line-strong bg-surface-2',
        )}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 600, damping: 35 }}
          className={cn(
            'size-3 rounded-full shadow-sm',
            checked ? 'ml-[15px] bg-white' : 'ml-[2px] bg-muted',
          )}
        />
      </button>
      {showLabel && (
        <label htmlFor={id} className="cursor-pointer text-xs text-muted select-none">
          {label}
        </label>
      )}
    </span>
  )
}
