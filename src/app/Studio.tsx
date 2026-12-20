import { Suspense, useCallback, useEffect, useMemo } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Download } from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import { allTraces, useTraceLibrary } from '@/core/traces/registry'
import { downloadTrace } from '@/core/trace/export'
import { IconButton, Skeleton, Tabs } from '@/design'
import { cn } from '@/lib/cn'
import { useStudioUrl } from './useStudioUrl'
import { useUiStore } from './store'
import { VIEWS, getView } from './views'
import { DEFAULT_TRACE_ID } from './config'
import { ErrorBoundary } from './ErrorBoundary'
import { useGlobalShortcuts } from './useGlobalShortcuts'
import { TopBar } from './shell/TopBar'
import { Sidebar } from './shell/Sidebar'
import { PlaybackBar } from './shell/PlaybackBar'
import { InspectorPanel } from './shell/InspectorPanel'
import { CommandPalette } from './shell/CommandPalette'
import { ShortcutsDialog } from './shell/ShortcutsDialog'
import { ImportDialog } from './shell/ImportDialog'
import { useSharedTraceImport } from '@/features/live'

export default function Studio() {
  const { traceId, viewId, setTrace, setView } = useStudioUrl()
  useSharedTraceImport((t) => setTrace(t.id))
  const library = useTraceLibrary()
  const trace = library.getTrace(traceId)
  const loadTrace = usePlaybackStore((s) => s.loadTrace)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const inspectorOpen = useUiStore((s) => s.inspectorOpen)
  const view = getView(viewId)
  const traces = useMemo(() => allTraces(library), [library])

  // Unknown trace id in the URL: fall back to the default sample.
  useEffect(() => {
    if (!trace) setTrace(library.getTrace(DEFAULT_TRACE_ID) ? DEFAULT_TRACE_ID : traces[0]!.id)
  }, [trace, setTrace, library, traces])

  useEffect(() => {
    if (trace && usePlaybackStore.getState().trace !== trace) loadTrace(trace)
  }, [trace, loadTrace])

  const cycleTrace = useCallback(
    (dir: 1 | -1) => {
      const i = traces.findIndex((t) => t.id === traceId)
      const next = traces[(i + dir + traces.length) % traces.length]
      if (next) setTrace(next.id)
    },
    [traces, traceId, setTrace],
  )

  useGlobalShortcuts({ onSelectView: setView, onCycleTrace: cycleTrace })

  useEffect(() => {
    document.title = trace ? `${trace.title} · Agent Trace Studio` : 'Agent Trace Studio'
  }, [trace])

  const ViewComponent = view.component

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <TopBar traceId={traceId} onSelectTrace={setTrace} />
      <div className="flex min-h-0 flex-1">
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.aside
              key="sidebar"
              aria-label="Trace library"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 256, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 400, damping: 40 }}
              className="hidden shrink-0 overflow-hidden border-r border-line bg-bg/40 backdrop-blur-xl md:block"
            >
              <div className="h-full w-[256px]">
                <Sidebar traceId={traceId} onSelectTrace={setTrace} />
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        <main className="flex min-w-0 flex-1 flex-col" id="main">
          <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-4">
            <div className="-my-2 min-w-0 [scrollbar-width:none] overflow-x-auto py-2">
              <Tabs
                label="Views"
                value={view.id}
                onChange={setView}
                items={VIEWS.map((v) => ({
                  id: v.id,
                  label: v.label,
                  icon: <v.icon />,
                  hint: v.badge ? (
                    <span
                      className="size-1.5 rounded-full bg-subtle/60"
                      title={v.badge}
                      aria-label={`(${v.badge})`}
                    />
                  ) : undefined,
                }))}
              />
            </div>
            {trace && (
              <IconButton
                className="ml-auto"
                label="Export trace JSON"
                icon={<Download />}
                onClick={() => downloadTrace(trace)}
              />
            )}
          </div>
          <div className="relative min-h-0 flex-1">
            <ErrorBoundary resetKey={`${view.id}:${traceId}`} label={view.label}>
              <Suspense fallback={<ViewFallback />}>
                <motion.div
                  key={view.id}
                  className="absolute inset-0"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.2 }}
                >
                  <ViewComponent />
                </motion.div>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>

        <div className={cn('hidden lg:flex', !inspectorOpen && 'lg:hidden')}>
          <InspectorPanel />
        </div>
      </div>
      <PlaybackBar />

      <CommandPalette onSelectTrace={setTrace} onSelectView={setView} />
      <ShortcutsDialog />
      <ImportDialog onImported={setTrace} />
      <span className="sr-only" aria-live="polite">
        {view.label} view
      </span>
    </div>
  )
}

function ViewFallback() {
  return (
    <div className="flex flex-col gap-3 p-6">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="h-14" style={{ opacity: 1 - i * 0.14 }} />
      ))}
    </div>
  )
}
