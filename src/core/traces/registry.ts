import { create } from 'zustand'
import type { Trace } from '@/core/trace/schema'
import { validateTrace } from '@/core/trace/validate'
import { getSampleTraces } from './samples'

/**
 * Trace library: the bundled samples plus traces imported by the visitor
 * (persisted to localStorage). Views should not mutate traces; add a new one
 * via `addTrace` instead.
 */
const STORAGE_KEY = 'ats:imported-traces:v1'

export const IMPORTED_STORAGE_KEY = STORAGE_KEY

/** Read persisted imported traces, dropping any that no longer validate. */
export function loadImported(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): Trace[] {
  if (!storage) return []
  try {
    const raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]') as unknown[]
    if (!Array.isArray(raw)) return []
    return raw.flatMap((t) => {
      const r = validateTrace(t)
      return r.ok ? [r.trace] : []
    })
  } catch {
    return []
  }
}

function saveImported(
  traces: Trace[],
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  if (!storage) return
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(traces))
  } catch {
    /* quota exceeded: keep in memory only */
  }
}

export interface TraceLibraryState {
  samples: Trace[]
  imported: Trace[]
  /** Add (or replace by id) an imported trace. Returns its id. */
  addTrace: (trace: Trace) => string
  removeTrace: (id: string) => void
  getTrace: (id: string) => Trace | undefined
}

export const useTraceLibrary = create<TraceLibraryState>()((set, get) => ({
  samples: getSampleTraces(),
  imported: loadImported(),
  addTrace: (trace) => {
    const imported = [trace, ...get().imported.filter((t) => t.id !== trace.id)]
    saveImported(imported)
    set({ imported })
    return trace.id
  },
  removeTrace: (id) => {
    const imported = get().imported.filter((t) => t.id !== id)
    saveImported(imported)
    set({ imported })
  },
  getTrace: (id) =>
    get().imported.find((t) => t.id === id) ?? get().samples.find((t) => t.id === id),
}))

export function allTraces(state: Pick<TraceLibraryState, 'samples' | 'imported'>): Trace[] {
  return [...state.imported, ...state.samples]
}
