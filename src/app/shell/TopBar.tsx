import { Link } from 'react-router'
import { Command, Keyboard, Moon, PanelLeft, PanelRight, Search, Sun } from 'lucide-react'
import { useUiStore } from '../store'
import { REPO_URL } from '../config'
import { IconButton, Kbd, Badge } from '@/design'
import { useTraceLibrary } from '@/core/traces/registry'
import { isSampleTrace } from '@/core/traces/samples'
import { getModelPrice } from '@/core/pricing/cost'
import { Logo } from './Logo'
import { GitHubIcon } from './GitHubIcon'
import { TracePicker } from './TracePicker'

export function TopBar({
  traceId,
  onSelectTrace,
}: {
  traceId: string
  onSelectTrace: (id: string) => void
}) {
  const theme = useUiStore((s) => s.theme)
  const toggleTheme = useUiStore((s) => s.toggleTheme)
  const sidebarOpen = useUiStore((s) => s.sidebarOpen)
  const inspectorOpen = useUiStore((s) => s.inspectorOpen)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const toggleInspector = useUiStore((s) => s.toggleInspector)
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen)
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen)
  const trace = useTraceLibrary((s) => s.getTrace(traceId))

  return (
    <header className="relative z-20 flex h-13 shrink-0 items-center gap-2 border-b border-line bg-bg/60 px-3 backdrop-blur-xl">
      <IconButton
        label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        shortcut="b"
        icon={<PanelLeft />}
        onClick={toggleSidebar}
        active={sidebarOpen}
      />
      <Link to="/" className="mr-2 rounded-lg focus-ring" aria-label="Agent Trace Studio home">
        <Logo />
      </Link>
      <span className="h-5 w-px bg-line" aria-hidden />
      <TracePicker traceId={traceId} onSelect={onSelectTrace} />
      {trace && isSampleTrace(trace) && (
        <Badge
          tone="warning"
          className="hidden lg:inline-flex"
          title="Hand-authored illustrative trace, not a real recording"
        >
          Illustrative sample
        </Badge>
      )}
      {trace && (
        <Badge tone="accent" className="hidden xl:inline-flex">
          {getModelPrice(trace.model)?.label ?? trace.model}
        </Badge>
      )}

      <div className="ml-auto flex items-center gap-1">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="mr-1 hidden h-8 w-56 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-2/60 px-2.5 text-[13px] text-subtle focus-ring transition-colors hover:border-line-strong hover:text-muted md:flex"
          aria-label="Open command palette"
        >
          <Search className="size-3.5" />
          <span className="flex-1 text-left">Search or jump to…</span>
          <Kbd combo="mod+k" />
        </button>
        <IconButton
          className="md:hidden"
          label="Command palette"
          shortcut="mod+k"
          icon={<Command />}
          onClick={() => setPaletteOpen(true)}
        />
        <IconButton
          label="Keyboard shortcuts"
          shortcut="?"
          icon={<Keyboard />}
          onClick={() => setShortcutsOpen(true)}
        />
        <IconButton
          label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          shortcut="t"
          icon={theme === 'dark' ? <Sun /> : <Moon />}
          onClick={toggleTheme}
        />
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="View source on GitHub"
          className="inline-flex size-8.5 items-center justify-center rounded-lg text-muted focus-ring transition-colors hover:bg-surface-hover hover:text-fg"
        >
          <GitHubIcon className="size-4" />
        </a>
        <IconButton
          label={inspectorOpen ? 'Hide inspector' : 'Show inspector'}
          shortcut="i"
          icon={<PanelRight />}
          onClick={toggleInspector}
          active={inspectorOpen}
        />
      </div>
    </header>
  )
}
