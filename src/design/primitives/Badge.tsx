import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-muted border-line',
  accent: 'bg-accent/12 text-accent border-accent/30',
  success: 'bg-kind-tool_result/12 text-kind-tool_result border-kind-tool_result/30',
  warning: 'bg-kind-tool_call/12 text-kind-tool_call border-kind-tool_call/30',
  danger: 'bg-kind-error/12 text-kind-error border-kind-error/30',
  info: 'bg-kind-user/12 text-kind-user border-kind-user/30',
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone
  size?: 'sm' | 'md'
}

export function Badge({ tone = 'neutral', size = 'sm', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-medium whitespace-nowrap',
        size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-6 px-2.5 text-xs',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}
