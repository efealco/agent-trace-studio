import { useCallback } from 'react'
import { useSearchParams } from 'react-router'
import { DEFAULT_TRACE_ID } from './config'
import { DEFAULT_VIEW_ID } from './views'

/** Trace and view live in the URL (`/studio?trace=…&view=…`) so links are shareable. */
export function useStudioUrl() {
  const [params, setParams] = useSearchParams()
  const traceId = params.get('trace') ?? DEFAULT_TRACE_ID
  const viewId = params.get('view') ?? DEFAULT_VIEW_ID

  const update = useCallback(
    (patch: { trace?: string; view?: string }) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (patch.trace) next.set('trace', patch.trace)
          if (patch.view) next.set('view', patch.view)
          return next
        },
        { replace: true },
      )
    },
    [setParams],
  )

  const setTrace = useCallback((trace: string) => update({ trace }), [update])
  const setView = useCallback((view: string) => update({ view }), [update])
  return { traceId, viewId, setTrace, setView }
}
