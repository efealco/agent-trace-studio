import { useCallback, useRef } from 'react'
import { Inspector } from '@/features/inspector'
import { INSPECTOR_MAX, INSPECTOR_MIN, useUiStore } from '../store'

/** Resizable right panel hosting the inspector. Drag the left edge or use arrow keys on it. */
export function InspectorPanel() {
  const width = useUiStore((s) => s.inspectorWidth)
  const setWidth = useUiStore((s) => s.setInspectorWidth)
  const start = useRef<{ x: number; w: number } | null>(null)

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!start.current) return
      setWidth(start.current.w + (start.current.x - e.clientX))
    },
    [setWidth],
  )

  return (
    <aside
      aria-label="Inspector"
      className="relative flex h-full shrink-0 border-l border-line bg-bg/40 backdrop-blur-xl"
      style={{ width }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize inspector"
        aria-valuemin={INSPECTOR_MIN}
        aria-valuemax={INSPECTOR_MAX}
        aria-valuenow={width}
        tabIndex={0}
        className="group absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none focus-visible:outline-none"
        onPointerDown={(e) => {
          start.current = { x: e.clientX, w: width }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => {
          start.current = null
          e.currentTarget.releasePointerCapture(e.pointerId)
        }}
        onDoubleClick={() => setWidth(360)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setWidth(width + 24)
          else if (e.key === 'ArrowRight') setWidth(width - 24)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-transparent transition-colors group-hover:bg-accent/60 group-focus-visible:bg-accent group-active:bg-accent" />
      </div>
      <div className="min-w-0 flex-1">
        <Inspector />
      </div>
    </aside>
  )
}
