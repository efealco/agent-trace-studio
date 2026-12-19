import { useEffect } from 'react'
import { nextSpeed } from '@/core/playback/engine'
import { usePlaybackStore } from '@/core/playback/store'
import { useUiStore } from './store'
import { VIEWS } from './views'

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

/** Studio-wide keyboard shortcuts. See src/app/shortcuts.ts for the list. */
export function useGlobalShortcuts(opts: {
  onSelectView: (id: string) => void
  onCycleTrace: (dir: 1 | -1) => void
}) {
  const { onSelectView, onCycleTrace } = opts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUiStore.getState()
      const pb = usePlaybackStore.getState()
      const mod = e.metaKey || e.ctrlKey

      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ui.setPaletteOpen(!ui.paletteOpen)
        return
      }
      if (mod || e.altKey || isTypingTarget(e.target)) return
      if (ui.paletteOpen || ui.shortcutsOpen || ui.importOpen) return
      // Let focused interactive widgets (tabs, sliders, buttons) keep Space/Enter.
      const target = e.target as HTMLElement | null
      const onButton = target?.closest('button,[role="tab"],a,[role="switch"]')

      switch (e.key) {
        case ' ':
          if (onButton) return
          e.preventDefault()
          pb.toggle()
          return
        case 'ArrowRight':
          if (target?.closest('[role="tablist"],[role="separator"]')) return
          e.preventDefault()
          if (e.shiftKey) pb.seek(pb.durationMs)
          else pb.stepForward()
          return
        case 'ArrowLeft':
          if (target?.closest('[role="tablist"],[role="separator"]')) return
          e.preventDefault()
          if (e.shiftKey) pb.seek(0)
          else pb.stepBack()
          return
        case ']':
          pb.setSpeed(nextSpeed(pb.speed, 1))
          return
        case '[':
          pb.setSpeed(nextSpeed(pb.speed, -1))
          return
        case '?':
          ui.setShortcutsOpen(true)
          return
        case 'i':
          ui.toggleInspector()
          return
        case 'b':
          ui.toggleSidebar()
          return
        case 't':
          ui.toggleTheme()
          return
        case 'j':
          onCycleTrace(1)
          return
        case 'k':
          onCycleTrace(-1)
          return
      }
      const view = VIEWS.find((v) => v.shortcut === e.key)
      if (view) {
        e.preventDefault()
        onSelectView(view.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onSelectView, onCycleTrace])
}
