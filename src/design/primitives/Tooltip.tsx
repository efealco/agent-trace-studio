import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
  type FocusEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Kbd } from './Kbd'

export interface TooltipProps {
  content: ReactNode
  shortcut?: string
  side?: 'top' | 'bottom'
  delay?: number
  children: ReactNode
}

/**
 * Lightweight tooltip (hover + keyboard focus), rendered in a portal. The
 * trigger is wrapped in a `display: contents` span, so layout is unaffected.
 * Triggers should carry their own accessible name (e.g. aria-label).
 */
export function Tooltip({
  content,
  shortcut,
  side = 'bottom',
  delay = 350,
  children,
}: TooltipProps) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState({ x: 0, y: 0, side })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const show = (wrapper: HTMLElement, immediate: boolean) => {
    const el = (wrapper.firstElementChild as HTMLElement | null) ?? wrapper
    clearTimeout(timer.current)
    timer.current = setTimeout(
      () => {
        const r = el.getBoundingClientRect()
        // Flip when there is no room on the preferred side.
        const actual =
          side === 'bottom' && r.bottom + 40 > window.innerHeight
            ? 'top'
            : side === 'top' && r.top < 40
              ? 'bottom'
              : side
        const x = Math.min(window.innerWidth - 80, Math.max(80, r.left + r.width / 2))
        setPos({ x, y: actual === 'bottom' ? r.bottom + 8 : r.top - 8, side: actual })
        setOpen(true)
      },
      immediate ? 0 : delay,
    )
  }
  const hide = () => {
    clearTimeout(timer.current)
    setOpen(false)
  }

  return (
    <>
      <span
        className="contents"
        onPointerEnter={(e: PointerEvent<HTMLSpanElement>) =>
          e.pointerType === 'mouse' && show(e.currentTarget, false)
        }
        onPointerLeave={hide}
        onPointerDown={hide}
        onFocus={(e: FocusEvent<HTMLSpanElement>) => {
          if ((e.target as HTMLElement).matches(':focus-visible')) show(e.currentTarget, true)
        }}
        onBlur={hide}
      >
        {children}
      </span>
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                id={id}
                role="tooltip"
                initial={{ opacity: 0, y: pos.side === 'bottom' ? -3 : 3, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.08 } }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                style={{
                  left: pos.x,
                  top: pos.y,
                  translateX: '-50%',
                  translateY: pos.side === 'bottom' ? 0 : '-100%',
                }}
                className="pointer-events-none fixed z-[100] flex items-center gap-2 rounded-md border border-line-strong bg-bg-elevated px-2 py-1 text-xs font-medium whitespace-nowrap text-fg shadow-elevated"
              >
                {content}
                {shortcut && <Kbd combo={shortcut} />}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  )
}
