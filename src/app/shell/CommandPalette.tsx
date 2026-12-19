import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  CornerDownLeft,
  Download,
  FileText,
  Keyboard,
  Moon,
  Pause,
  Play,
  Search,
  Upload,
} from 'lucide-react'
import { usePlaybackStore } from '@/core/playback/store'
import { allTraces, useTraceLibrary } from '@/core/traces/registry'
import { downloadTrace } from '@/core/trace/export'
import { stepSummary, stepTitle } from '@/core/trace/utils'
import { Dialog, KindIcon, Kbd, formatClock } from '@/design'
import { cn } from '@/lib/cn'
import { useUiStore } from '../store'
import { VIEWS } from '../views'

interface Command {
  id: string
  group: 'Views' | 'Actions' | 'Traces' | 'Steps'
  label: string
  hint?: string
  icon: ReactNode
  shortcut?: string
  keywords?: string
  perform: () => void
}

export function CommandPalette({
  onSelectTrace,
  onSelectView,
}: {
  onSelectTrace: (id: string) => void
  onSelectView: (id: string) => void
}) {
  const open = useUiStore((s) => s.paletteOpen)
  const setOpen = useUiStore((s) => s.setPaletteOpen)
  const close = () => setOpen(false)
  return (
    <Dialog open={open} onClose={close} bare position="top" className="max-w-xl">
      {open && (
        <PaletteBody close={close} onSelectTrace={onSelectTrace} onSelectView={onSelectView} />
      )}
    </Dialog>
  )
}

function PaletteBody({
  close,
  onSelectTrace,
  onSelectView,
}: {
  close: () => void
  onSelectTrace: (id: string) => void
  onSelectView: (id: string) => void
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const library = useTraceLibrary()
  const trace = usePlaybackStore((s) => s.trace)
  const timeline = usePlaybackStore((s) => s.timeline)
  const playing = usePlaybackStore((s) => s.playing)

  const commands = useMemo<Command[]>(() => {
    const ui = useUiStore.getState()
    const pb = usePlaybackStore.getState()
    const list: Command[] = [
      ...VIEWS.map((v) => ({
        id: `view:${v.id}`,
        group: 'Views' as const,
        label: `Go to ${v.label}`,
        hint: v.description,
        icon: <v.icon />,
        shortcut: v.shortcut,
        perform: () => onSelectView(v.id),
      })),
      {
        id: 'act:play',
        group: 'Actions',
        label: playing ? 'Pause playback' : 'Play trace',
        icon: playing ? <Pause /> : <Play />,
        shortcut: 'space',
        perform: pb.toggle,
      },
      {
        id: 'act:theme',
        group: 'Actions',
        label: 'Toggle theme',
        icon: <Moon />,
        shortcut: 't',
        keywords: 'dark light',
        perform: ui.toggleTheme,
      },
      {
        id: 'act:import',
        group: 'Actions',
        label: 'Import trace…',
        icon: <Upload />,
        keywords: 'upload open file anthropic',
        perform: () => ui.setImportOpen(true),
      },
      ...(trace
        ? [
            {
              id: 'act:export',
              group: 'Actions' as const,
              label: 'Export current trace as JSON',
              icon: <Download />,
              keywords: 'download save',
              perform: () => downloadTrace(trace),
            },
          ]
        : []),
      {
        id: 'act:shortcuts',
        group: 'Actions',
        label: 'Keyboard shortcuts',
        icon: <Keyboard />,
        shortcut: '?',
        perform: () => ui.setShortcutsOpen(true),
      },
      ...allTraces(library).map((t) => ({
        id: `trace:${t.id}`,
        group: 'Traces' as const,
        label: t.title,
        hint: `${t.steps.length} steps`,
        icon: <FileText />,
        keywords: t.tags.join(' '),
        perform: () => onSelectTrace(t.id),
      })),
      ...(timeline?.steps ?? []).map((s) => ({
        id: `step:${s.id}`,
        group: 'Steps' as const,
        label: stepTitle(s),
        hint: `${formatClock(s.startMs)} · ${stepSummary(s, 60)}`,
        icon: <KindIcon step={s} size="sm" />,
        keywords: `${s.agent} ${s.kind} ${stepSummary(s, 400)}`,
        perform: () => pb.selectStep(s.id),
      })),
    ]
    return list
  }, [library, trace, timeline, playing, onSelectTrace, onSelectView])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q)
      return commands
        .filter((c) => c.group !== 'Steps')
        .concat(commands.filter((c) => c.group === 'Steps').slice(0, 6))
    const terms = q.split(/\s+/)
    return commands
      .map((c) => {
        const hay = `${c.label} ${c.hint ?? ''} ${c.keywords ?? ''} ${c.group}`.toLowerCase()
        if (!terms.every((t) => hay.includes(t))) return null
        const score = (c.label.toLowerCase().startsWith(q) ? 0 : 1) + (c.group === 'Steps' ? 1 : 0)
        return { c, score }
      })
      .filter((x): x is { c: Command; score: number } => x !== null)
      .sort((a, b) => a.score - b.score)
      .slice(0, 40)
      .map((x) => x.c)
  }, [commands, query])

  const index = Math.min(active, Math.max(0, results.length - 1))

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${index}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const run = (c: Command | undefined) => {
    if (!c) return
    close()
    // Let the dialog close (and restore focus) before running the command.
    requestAnimationFrame(() => c.perform())
  }

  return (
    <div className="flex max-h-[min(70vh,560px)] flex-col">
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search className="size-4 text-subtle" aria-hidden />
        <input
          data-autofocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((i) => Math.min(results.length - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              run(results[index])
            }
          }}
          placeholder="Search views, traces, steps and actions…"
          aria-label="Command"
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={results[index] ? `cmd-${results[index].id}` : undefined}
          className="h-13 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-subtle"
        />
        <Kbd combo="esc" />
      </div>
      <div ref={listRef} id="palette-list" role="listbox" className="flex-1 overflow-y-auto p-1.5">
        {results.length === 0 && (
          <p className="px-3 py-8 text-center text-sm text-subtle">No results for “{query}”</p>
        )}
        {results.map((c, i) => {
          const header = c.group !== results[i - 1]?.group ? c.group : null
          return (
            <div key={c.id}>
              {header && (
                <div className="px-2.5 pt-2.5 pb-1 text-[10.5px] font-semibold tracking-wider text-subtle uppercase">
                  {header}
                </div>
              )}
              <div
                id={`cmd-${c.id}`}
                role="option"
                aria-selected={i === index}
                data-index={i}
                onPointerMove={() => setActive(i)}
                onClick={() => run(c)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] [&_svg]:size-4',
                  i === index ? 'bg-surface-hover text-fg' : 'text-muted',
                )}
              >
                <span className="flex w-5 justify-center text-subtle">{c.icon}</span>
                <span
                  className={cn(
                    'shrink-0 font-medium',
                    c.group === 'Steps' && 'font-mono text-[12.5px]',
                  )}
                >
                  {c.label}
                </span>
                {c.hint && (
                  <span className="min-w-0 flex-1 truncate text-xs text-subtle">{c.hint}</span>
                )}
                {!c.hint && <span className="flex-1" />}
                {c.shortcut && <Kbd combo={c.shortcut} />}
                {i === index && !c.shortcut && <CornerDownLeft className="text-subtle" />}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
