import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'dark' | 'light'

/** UI chrome state (not playback). Persisted to localStorage. */
export interface UiState {
  theme: Theme
  sidebarOpen: boolean
  inspectorOpen: boolean
  inspectorWidth: number
  paletteOpen: boolean
  shortcutsOpen: boolean
  importOpen: boolean
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  setInspectorOpen: (open: boolean) => void
  toggleInspector: () => void
  setInspectorWidth: (px: number) => void
  setPaletteOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
  setImportOpen: (open: boolean) => void
}

export const INSPECTOR_MIN = 300
export const INSPECTOR_MAX = 680

export function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
}

export const useUiStore = create<UiState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      sidebarOpen: true,
      inspectorOpen: true,
      inspectorWidth: 360,
      paletteOpen: false,
      shortcutsOpen: false,
      importOpen: false,
      setTheme: (theme) => {
        applyTheme(theme)
        set({ theme })
      },
      toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
      setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
      toggleInspector: () => set({ inspectorOpen: !get().inspectorOpen }),
      setInspectorWidth: (px) =>
        set({ inspectorWidth: Math.round(Math.min(INSPECTOR_MAX, Math.max(INSPECTOR_MIN, px))) }),
      setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
      setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
      setImportOpen: (importOpen) => set({ importOpen }),
    }),
    {
      name: 'ats:ui:v1',
      partialize: (s) => ({
        theme: s.theme,
        sidebarOpen: s.sidebarOpen,
        inspectorOpen: s.inspectorOpen,
        inspectorWidth: s.inspectorWidth,
      }),
      onRehydrateStorage: () => (state) => applyTheme(state?.theme ?? 'dark'),
    },
  ),
)
