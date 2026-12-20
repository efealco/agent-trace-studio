import { useEffect } from 'react'
import { create } from 'zustand'
import type { Trace } from '@/core/trace/schema'
import { useTraceLibrary } from '@/core/traces/registry'
import { decodeTrace, payloadFromHash } from './codec'

/**
 * Opens `#t=<payload>` share links: decodes the trace, adds it to the library
 * and hands it to `onImported` (which selects it), then strips the hash so a
 * reload does not import it twice.
 *
 * Shell integration (one line in src/app/Studio.tsx, see docs/SHARED_CHANGES.md):
 *   useSharedTraceImport((trace) => setTrace(trace.id))
 * Until then the Live view calls it, and share links point at `?view=live`.
 */
export interface ShareImportState {
  status: 'idle' | 'loading' | 'imported' | 'error'
  trace: Trace | null
  error: string | null
  dismiss: () => void
}

export const useShareImportStatus = create<ShareImportState>()((set) => ({
  status: 'idle',
  trace: null,
  error: null,
  dismiss: () => set({ status: 'idle', trace: null, error: null }),
}))

// Captured when this module loads (with the studio chunk), before any routing
// side effect can rewrite the URL.
let pendingPayload: string | null =
  typeof location === 'undefined' ? null : payloadFromHash(location.hash)

function clearHash() {
  try {
    history.replaceState(history.state, '', location.pathname + location.search)
  } catch {
    /* non-browser environment */
  }
}

/** Import a share-link payload into the library. Exported for tests. */
export async function importSharePayload(payload: string): Promise<Trace> {
  useShareImportStatus.setState({ status: 'loading', trace: null, error: null })
  try {
    const trace = await decodeTrace(payload)
    useTraceLibrary.getState().addTrace(trace)
    useShareImportStatus.setState({ status: 'imported', trace, error: null })
    return trace
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    useShareImportStatus.setState({ status: 'error', trace: null, error })
    throw e
  }
}

export function useSharedTraceImport(onImported?: (trace: Trace) => void): void {
  useEffect(() => {
    const consume = () => {
      const payload = payloadFromHash(location.hash) ?? pendingPayload
      pendingPayload = null
      if (!payload) return
      clearHash()
      importSharePayload(payload).then(
        // Not cancelled on unmount: StrictMode remounts would otherwise drop the import.
        (trace) => onImported?.(trace),
        () => {
          /* surfaced through useShareImportStatus */
        },
      )
    }
    consume()
    window.addEventListener('hashchange', consume)
    return () => window.removeEventListener('hashchange', consume)
    // Run once per mount; `onImported` is read at import time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
