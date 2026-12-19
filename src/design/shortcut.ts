const isMac =
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/** Render a key combo like "mod+k" as platform-aware keycaps. */
export function formatShortcut(combo: string): string[] {
  return combo.split('+').map((k) => {
    const key = k.trim().toLowerCase()
    if (key === 'mod') return isMac ? '⌘' : 'Ctrl'
    if (key === 'shift') return '⇧'
    if (key === 'alt') return isMac ? '⌥' : 'Alt'
    if (key === 'space') return 'Space'
    if (key === 'arrowleft' || key === 'left') return '←'
    if (key === 'arrowright' || key === 'right') return '→'
    if (key === 'escape' || key === 'esc') return 'Esc'
    return key.length === 1 ? key.toUpperCase() : k
  })
}
