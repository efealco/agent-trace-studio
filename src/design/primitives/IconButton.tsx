import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Tooltip } from './Tooltip'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible label; also shown as tooltip unless `tooltip={false}`. */
  label: string
  icon: ReactNode
  size?: 'sm' | 'md' | 'lg'
  variant?: 'ghost' | 'secondary' | 'primary'
  active?: boolean
  tooltip?: ReactNode | false
  shortcut?: string
}

const sizes = { sm: 'size-7 rounded-md', md: 'size-8.5 rounded-lg', lg: 'size-11 rounded-xl' }
const variants = {
  ghost: 'text-muted hover:text-fg hover:bg-surface-hover',
  secondary:
    'text-fg bg-surface-2 border border-line hover:bg-surface-hover hover:border-line-strong',
  primary:
    'text-white bg-accent-gradient shadow-[0_0_0_1px_rgb(255_255_255/0.14)_inset,0_6px_20px_-6px_rgb(176_82_245/0.7)] hover:brightness-110',
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    icon,
    size = 'md',
    variant = 'ghost',
    active,
    tooltip,
    shortcut,
    className,
    type = 'button',
    ...props
  },
  ref,
) {
  const button = (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center focus-ring transition-[background-color,color,filter,transform] duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4',
        sizes[size],
        variants[variant],
        active && 'bg-surface-hover text-fg',
        className,
      )}
      {...props}
    >
      {icon}
    </button>
  )
  if (tooltip === false) return button
  return (
    <Tooltip content={tooltip ?? label} shortcut={shortcut}>
      {button}
    </Tooltip>
  )
})
