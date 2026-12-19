/** Single source of truth for keyboard shortcuts (used by the handler and help dialog). */
export interface ShortcutDef {
  combo: string
  label: string
  group: 'Playback' | 'Navigation' | 'General'
}

export const SHORTCUTS: readonly ShortcutDef[] = [
  { combo: 'space', label: 'Play / pause', group: 'Playback' },
  { combo: 'arrowleft', label: 'Previous step', group: 'Playback' },
  { combo: 'arrowright', label: 'Next step', group: 'Playback' },
  { combo: 'shift+arrowleft', label: 'Jump to start', group: 'Playback' },
  { combo: 'shift+arrowright', label: 'Jump to end', group: 'Playback' },
  { combo: '[', label: 'Slower', group: 'Playback' },
  { combo: ']', label: 'Faster', group: 'Playback' },
  { combo: 'mod+k', label: 'Command palette', group: 'Navigation' },
  { combo: '1', label: 'Switch view (1–6)', group: 'Navigation' },
  { combo: 'j', label: 'Next trace', group: 'Navigation' },
  { combo: 'k', label: 'Previous trace', group: 'Navigation' },
  { combo: 'i', label: 'Toggle inspector', group: 'General' },
  { combo: 'b', label: 'Toggle sidebar', group: 'General' },
  { combo: 't', label: 'Toggle theme', group: 'General' },
  { combo: '?', label: 'Keyboard shortcuts', group: 'General' },
]
