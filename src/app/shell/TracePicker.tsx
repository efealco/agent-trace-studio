import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { allTraces, useTraceLibrary } from '@/core/traces/registry'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/design'

/** Compact dropdown to switch traces from the top bar. */
export function TracePicker({
  traceId,
  onSelect,
}: {
  traceId: string
  onSelect: (id: string) => void
}) {
  const library = useTraceLibrary()
  const traces = allTraces(library)
  const current = library.getTrace(traceId)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select trace"
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 max-w-[18rem] min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] font-medium text-fg focus-ring transition-colors hover:bg-surface-hover"
      >
        <span className="truncate">{current?.title ?? 'Select a trace'}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-subtle" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label="Traces"
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, transition: { duration: 0.1 } }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute top-full left-0 z-50 mt-1.5 w-80 origin-top-left rounded-xl border border-line-strong bg-bg-elevated/95 p-1 shadow-elevated backdrop-blur-xl"
          >
            {traces.map((t) => (
              <li key={t.id} role="option" aria-selected={t.id === traceId}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(t.id)
                    setOpen(false)
                  }}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-2 rounded-lg px-2.5 py-2 text-left focus-ring transition-colors hover:bg-surface-hover',
                    t.id === traceId && 'bg-surface-2',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-fg">
                      {t.title}
                    </span>
                    <span className="block text-[11.5px] text-subtle">
                      {formatNumber(t.steps.length)} steps ·{' '}
                      {t.tags
                        .filter((x) => x !== 'sample')
                        .slice(0, 2)
                        .join(' · ')}
                    </span>
                  </span>
                  {t.id === traceId && <Check className="mt-0.5 size-3.5 text-accent" />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}
