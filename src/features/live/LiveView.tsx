import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  BarChart3,
  CheckCircle2,
  Download,
  FileUp,
  FlaskConical,
  GanttChart,
  KeyRound,
  ListTree,
  Network,
  Share2,
  Sparkles,
  TriangleAlert,
  X,
} from 'lucide-react'
import { useStudioUrl } from '@/app/useStudioUrl'
import { usePlaybackStore } from '@/core/playback/store'
import { useTraceLibrary } from '@/core/traces/registry'
import { downloadTrace } from '@/core/trace/export'
import { importJsonText } from '@/core/trace/importers'
import { Button, IconButton, ScrollArea, Tabs, formatCost, formatDuration } from '@/design'
import { cn } from '@/lib/cn'
import { RunPanel } from './ui/RunPanel'
import { RunFeed } from './ui/RunFeed'
import { CostMeter } from './ui/CostMeter'
import { meterTotals } from './ui/totals'
import { ShareDialog } from './ui/ShareDialog'
import { isRunning, startRun, stopRun, useLiveStore, type RunMode } from './state/liveStore'
import { useLiveSettings } from './state/settings'
import { loadApiKey, saveApiKey } from './agent/apiKey'
import { useShareImportStatus, useSharedTraceImport } from './share/useSharedTraceImport'

const STATUS_COPY: Record<string, { label: string; tone: string }> = {
  completed: { label: 'Run complete', tone: 'text-kind-tool_result' },
  stopped: { label: 'Stopped', tone: 'text-muted' },
  error: { label: 'Run failed', tone: 'text-kind-error' },
  refused: { label: 'Refused', tone: 'text-kind-error' },
  max_iterations: { label: 'Hit the turn cap', tone: 'text-kind-tool_call' },
}

export default function LiveView() {
  const { setTrace, setView } = useStudioUrl()
  const settings = useLiveSettings()
  const live = useLiveStore()
  const currentTrace = usePlaybackStore((s) => s.trace)
  const shareImport = useShareImportStatus()
  const [apiKey, setApiKey] = useState(loadApiKey)
  const [editing, setEditing] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string; id?: string } | null>(
    null,
  )
  const fileRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)

  useSharedTraceImport((trace) => setTrace(trace.id))

  const running = isRunning(live.status)
  const hasRun = live.trace !== null
  const collapsed = (running || hasRun) && !editing

  const onApiKeyChange = (key: string) => {
    setApiKey(key)
    saveApiKey(key)
  }

  const start = () => {
    setEditing(false)
    stickRef.current = true
    void startRun({
      mode: settings.mode,
      config: {
        prompt: settings.prompt,
        model: settings.model,
        effort: settings.effort,
        maxIterations: settings.maxIterations,
        tools: settings.tools,
      },
      apiKey,
      speed: settings.speed,
      onTraceCreated: setTrace,
    })
  }

  // Follow the stream while the visitor is at the bottom.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !running || !stickRef.current) return
    el.scrollTo({ top: el.scrollHeight })
  }, [live.trace, running])

  const importFile = useCallback(
    async (file: File) => {
      try {
        const trace = importJsonText(await file.text())
        useTraceLibrary.getState().addTrace(trace)
        setTrace(trace.id)
        setImportMsg({
          ok: true,
          text: `Imported “${trace.title}” (${trace.steps.length} steps)`,
          id: trace.id,
        })
      } catch (e) {
        setImportMsg({
          ok: false,
          text: e instanceof Error ? e.message.split('\n')[0]! : String(e),
        })
      }
    },
    [setTrace],
  )

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) void importFile(file)
  }

  const status = STATUS_COPY[live.status]
  const totals = live.trace ? meterTotals(live.trace) : null

  return (
    <div
      className="@container relative flex h-full flex-col"
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node))
          setDragging(false)
      }}
      onDrop={onDrop}
      data-testid="live-view"
    >
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4">
        <Tabs<RunMode>
          size="sm"
          label="Run mode"
          value={settings.mode}
          onChange={(mode) => !running && settings.set({ mode })}
          items={[
            {
              id: 'demo',
              label: 'Simulated demo',
              icon: <FlaskConical />,
              disabled: running && settings.mode !== 'demo',
            },
            {
              id: 'live',
              label: 'Your API key',
              icon: <KeyRound />,
              disabled: running && settings.mode !== 'live',
            },
          ]}
        />
        <AnimatePresence>
          {running && (
            <motion.span
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="ml-1 flex items-center gap-1.5 text-[12px] font-medium text-fg"
              role="status"
            >
              <span className="relative flex size-2">
                <span className="absolute inset-0 rounded-full bg-kind-error motion-safe:animate-ping" />
                <span className="relative size-2 rounded-full bg-kind-error" />
              </span>
              {live.mode === 'demo' ? 'Simulating' : 'Live'}
            </motion.span>
          )}
        </AnimatePresence>
        <div className="ml-auto flex items-center gap-0.5">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Import trace file"
            data-testid="live-import-input"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importFile(f)
              e.target.value = ''
            }}
          />
          <IconButton
            label="Import trace or Anthropic transcript (or drop a file)"
            icon={<FileUp />}
            onClick={() => fileRef.current?.click()}
          />
          <IconButton
            label="Export current trace as JSON"
            icon={<Download />}
            disabled={!currentTrace}
            onClick={() => currentTrace && downloadTrace(currentTrace)}
          />
          <Button
            size="sm"
            variant="secondary"
            className="ml-1"
            leftIcon={<Share2 className="size-3.5" />}
            disabled={!currentTrace || running}
            onClick={() => setShareOpen(true)}
          >
            Share link
          </Button>
        </div>
      </div>

      <ScrollArea
        ref={scrollRef}
        className="flex-1"
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140
        }}
      >
        <div className="mx-auto flex max-w-[820px] flex-col gap-4 px-5 pt-5 pb-10">
          <AnimatePresence initial={false}>
            {shareImport.status !== 'idle' && (
              <Notice
                key="share"
                tone={shareImport.status === 'error' ? 'error' : 'ok'}
                onClose={shareImport.dismiss}
              >
                {shareImport.status === 'loading' && 'Opening shared trace…'}
                {shareImport.status === 'error' &&
                  `Could not open the shared link: ${shareImport.error}`}
                {shareImport.status === 'imported' && shareImport.trace && (
                  <OpenIn
                    text={`Opened shared trace “${shareImport.trace.title}”`}
                    onOpen={(view) => setView(view)}
                  />
                )}
              </Notice>
            )}
            {importMsg && (
              <Notice
                key="import"
                tone={importMsg.ok ? 'ok' : 'error'}
                onClose={() => setImportMsg(null)}
              >
                {importMsg.ok ? (
                  <OpenIn text={importMsg.text} onOpen={(v) => setView(v)} />
                ) : (
                  `Import failed: ${importMsg.text}`
                )}
              </Notice>
            )}
          </AnimatePresence>

          <RunPanel
            running={running}
            collapsed={collapsed}
            onExpand={() => setEditing(true)}
            apiKey={apiKey}
            onApiKeyChange={onApiKeyChange}
            onStart={start}
            onStop={stopRun}
          />

          {live.status === 'error' && !live.trace && live.error && (
            <Notice tone="error">{live.error.message}</Notice>
          )}

          {live.trace ? (
            <>
              <div className="sticky top-0 z-10 -mx-2 bg-gradient-to-b from-bg via-bg/90 to-transparent px-2 pt-1 pb-3">
                <CostMeter
                  trace={live.trace}
                  running={running}
                  maxIterations={settings.maxIterations}
                />
              </div>
              {live.mode === 'demo' && (
                <p className="-mt-1 flex items-center gap-1.5 text-[11.5px] text-subtle">
                  <FlaskConical className="size-3 text-kind-user" />
                  Simulated run: scripted model output, real in-browser tool execution, no API
                  calls.
                </p>
              )}
              <RunFeed
                trace={live.trace}
                partials={live.partials}
                openStepIds={live.openStepIds}
                runningTools={live.runningTools}
              />
              <AnimatePresence>
                {!running && status && totals && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex flex-col gap-3 rounded-xl glass px-4 py-3.5 @lg:flex-row @lg:items-center"
                    data-testid="live-complete"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {live.status === 'completed' ? (
                        <CheckCircle2 className="size-4.5 shrink-0 text-kind-tool_result" />
                      ) : (
                        <TriangleAlert className={cn('size-4.5 shrink-0', status.tone)} />
                      )}
                      <div className="min-w-0">
                        <p className={cn('text-[13px] font-semibold', status.tone)}>
                          {status.label}
                        </p>
                        <p className="truncate text-[11.5px] text-subtle">
                          {totals.turns} turns · {totals.toolCalls} tool calls ·{' '}
                          {formatDuration(Number(live.trace.meta.elapsedMs ?? 0))} ·{' '}
                          {formatCost(totals.cost)} · saved to your library
                        </p>
                      </div>
                    </div>
                    <OpenButtons onOpen={(v) => setView(v)} className="@lg:ml-auto" />
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          ) : (
            !running && <Placeholder />
          )}
        </div>
      </ScrollArea>

      <AnimatePresence>
        {dragging && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-accent/60 bg-bg/80 backdrop-blur-sm"
          >
            <FileUp className="size-7 text-accent" />
            <p className="text-sm font-medium text-fg">Drop to import</p>
            <p className="text-[12px] text-subtle">
              A normalized trace or a raw Anthropic Messages transcript (.json)
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <ShareDialog trace={currentTrace} open={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  )
}

const VIEW_LINKS = [
  { id: 'list', label: 'Steps', icon: ListTree },
  { id: 'graph', label: 'Graph', icon: Network },
  { id: 'timeline', label: 'Timeline', icon: GanttChart },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
] as const

function OpenButtons({
  onOpen,
  className,
}: {
  onOpen: (view: string) => void
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {VIEW_LINKS.map((v) => (
        <Button
          key={v.id}
          size="sm"
          variant="ghost"
          leftIcon={<v.icon className="size-3.5" />}
          onClick={() => onOpen(v.id)}
        >
          {v.label}
        </Button>
      ))}
    </div>
  )
}

function OpenIn({ text, onOpen }: { text: string; onOpen: (view: string) => void }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span>{text}</span>
      <OpenButtons onOpen={onOpen} className="-my-1" />
    </span>
  )
}

function Notice({
  tone,
  children,
  onClose,
}: {
  tone: 'ok' | 'error'
  children: React.ReactNode
  onClose?: () => void
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px] text-fg',
        tone === 'ok'
          ? 'border-kind-tool_result/30 bg-kind-tool_result/8'
          : 'border-kind-error/30 bg-kind-error/8',
      )}
    >
      {tone === 'ok' ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-kind-tool_result" />
      ) : (
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-kind-error" />
      )}
      <div className="min-w-0 flex-1 leading-relaxed">{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          className="-m-0.5 cursor-pointer rounded p-0.5 text-subtle focus-ring hover:text-fg"
        >
          <X className="size-3.5" />
        </button>
      )}
    </motion.div>
  )
}

function Placeholder() {
  const rows = [
    { w: '62%', c: 'bg-kind-thinking' },
    { w: '80%', c: 'bg-kind-assistant' },
    { w: '45%', c: 'bg-kind-tool_call' },
    { w: '70%', c: 'bg-kind-tool_result' },
  ]
  return (
    <div className="relative overflow-hidden rounded-2xl border border-dashed border-line px-5 py-6">
      <div className="bg-grid absolute inset-0 opacity-60" aria-hidden />
      <div className="relative flex flex-col gap-4 @lg:flex-row @lg:items-center">
        <div className="flex flex-1 flex-col gap-2.5" aria-hidden>
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <span className={cn('size-2 rounded-full opacity-70', r.c)} />
              <span className="h-2 rounded-full bg-surface-2" style={{ width: r.w }} />
            </div>
          ))}
        </div>
        <div className="flex-1">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-fg">
            <Sparkles className="size-3.5 text-accent" /> The trace streams in here
          </p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
            Thinking summaries, token-by-token text, tool calls with their inputs as they are
            written, sandboxed results and a running cost meter. Every step lands in your library,
            so the Steps, Graph, Timeline and Analytics views follow along live.
          </p>
        </div>
      </div>
    </div>
  )
}
