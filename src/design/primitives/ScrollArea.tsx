import { forwardRef, type HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export interface ScrollAreaProps extends HTMLAttributes<HTMLDivElement> {
  /** Fade content at the top/bottom edges. */
  fade?: boolean
  orientation?: 'vertical' | 'horizontal' | 'both'
}

/** Scroll container with themed thin scrollbars and optional edge fades. */
export const ScrollArea = forwardRef<HTMLDivElement, ScrollAreaProps>(function ScrollArea(
  { fade, orientation = 'vertical', className, style, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        'min-h-0 overscroll-contain',
        orientation === 'vertical' && 'overflow-x-hidden overflow-y-auto',
        orientation === 'horizontal' && 'overflow-x-auto overflow-y-hidden',
        orientation === 'both' && 'overflow-auto',
        className,
      )}
      style={
        fade
          ? {
              maskImage:
                'linear-gradient(to bottom, transparent, black 12px, black calc(100% - 16px), transparent)',
              ...style,
            }
          : style
      }
      {...props}
    />
  )
})
