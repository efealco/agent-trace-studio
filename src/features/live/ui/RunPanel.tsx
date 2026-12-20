import { useId, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Calculator,
  Clock,
  Code2,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Lock,
  Play,
  Search,
  Settings2,
  Square,
  type LucideIcon,
} from 'lucide-react'
import { Badge, Button, Kbd, Tabs, formatShortcut } from '@/design'
import { cn } from '@/lib/cn'
import { DEMO_PROMPT } from '../agent/demoScript'
import { TOOLS, type ToolName } from '../tools/registry'
import { EFFORTS, LIVE_MODELS, useLiveSettings } from '../state/settings'
import { looksLikeApiKey } from '../agent/apiKey'

const TOOL_ICONS: Record<ToolName, LucideIcon> = {
  calculator: Calculator,
  run_js: Code2,
  search_docs: Search,
  get_time: Clock,
}

const EXAMPLE_PROMPTS = [
  {
    label: 'Leap-year seconds',
    prompt:
      'How many seconds are there in a leap year, and what is that number in hexadecimal? Then check our notes for one tip on prompt caching for agents.',
  },
  {
    label: 'Monte Carlo π',
    prompt:
      'Estimate π with a Monte Carlo simulation of 200,000 random points using run_js, then compare it to the real value with the calculator and report the error in percent.',
  },
  {
    label: 'Pick a vector DB',
    prompt:
      'Using our notes, recommend a vector database setup for 3M documents that need metadata filtering and exact-ID lookups. Keep it to five bullet points and cite the notes.',
  },
  {
    label: 'Time zones',
    prompt:
      'What time is it right now in Tokyo, San Francisco and Berlin? Which of the three cities are within business hours (9:00–17:00)?',
  },
]

export interface RunPanelProps {
  running: boolean
  collapsed: boolean
  onExpand: () => void
  apiKey: string
  onApiKeyChange: (key: string) => void
  onStart: () => void
  onStop: () => void
}

function Field({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: ReactNode
  htmlFor?: string
  hint?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <label
        htmlFor={htmlFor}
        className="text-[10.5px] font-semibold tracking-wider text-subtle uppercase"
      >
        {label}
      </label>
      {children}
      {hint && <p className="text-[11.5px] leading-snug text-subtle">{hint}</p>}
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-line bg-surface-2/70 px-3 text-[13px] text-fg placeholder:text-subtle focus-ring transition-colors hover:border-line-strong disabled:opacity-60'

export function RunPanel({
  running,
  collapsed,
  onExpand,
  apiKey,
  onApiKeyChange,
  onStart,
  onStop,
}: RunPanelProps) {
  const s = useLiveSettings()
  const ids = { prompt: useId(), model: useId(), iter: useId(), key: useId() }
  const [showKey, setShowKey] = useState(false)
  const demo = s.mode === 'demo'
  const keyOk = looksLikeApiKey(apiKey)
  const canRun = demo || (apiKey.trim().length > 0 && s.prompt.trim().length > 0)
  const modelLabel = LIVE_MODELS.find((m) => m.id === s.model)?.label ?? s.model

  const runButton = running ? (
    <Button
      variant="danger"
      leftIcon={<Square className="size-3.5 fill-current" />}
      onClick={onStop}
    >
      Stop
    </Button>
  ) : (
    <Button
      variant="primary"
      leftIcon={<Play className="size-3.5 fill-current" />}
      onClick={onStart}
      disabled={!canRun}
      data-testid="live-run-button"
    >
      {demo ? 'Start simulated run' : 'Run agent'}
    </Button>
  )

  if (collapsed) {
    return (
      <motion.section
        layout
        aria-label="Run configuration"
        className="flex items-center gap-3 rounded-xl glass px-3.5 py-2.5"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2 text-muted [&_svg]:size-3.5">
          {demo ? <FlaskConical /> : <KeyRound />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] text-fg">{demo ? DEMO_PROMPT : s.prompt}</p>
          <p className="mt-0.5 truncate text-[11.5px] text-subtle">
            {demo ? 'Simulated' : 'Live'} · {modelLabel} · effort {s.effort} · max {s.maxIterations}{' '}
            turns · {demo ? TOOLS.length : s.tools.length} tools
          </p>
        </div>
        {!running && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<Settings2 className="size-3.5" />}
            onClick={onExpand}
          >
            Edit
          </Button>
        )}
        {runButton}
      </motion.section>
    )
  }

  return (
    <motion.section
      layout
      aria-label="Run an agent"
      className="overflow-hidden rounded-2xl glass shadow-elevated"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canRun && !running) {
          e.preventDefault()
          onStart()
        }
      }}
    >
      <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <span className="relative flex size-7 items-center justify-center rounded-lg bg-accent-gradient text-white shadow-[0_6px_18px_-6px_rgb(176_82_245/0.7)] [&_svg]:size-3.5">
          <Play className="fill-current" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-semibold tracking-tight text-fg">Run an agent</h2>
          <p className="text-[11.5px] text-subtle">
            Streaming tool-use loop, recorded live as a trace
          </p>
        </div>
        <Badge tone={demo ? 'info' : 'accent'} className="ml-auto">
          {demo ? 'Simulated · no key' : 'Live · your key'}
        </Badge>
      </header>

      <div className="flex flex-col gap-4 p-4">
        <AnimatePresence mode="popLayout" initial={false}>
          {demo ? (
            <motion.div
              key="demo"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex items-start gap-3 rounded-xl border border-kind-user/25 bg-kind-user/8 px-3.5 py-3"
            >
              <FlaskConical className="mt-0.5 size-4 shrink-0 text-kind-user" />
              <div className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-muted">
                <p>
                  <span className="font-medium text-fg">Simulated run.</span> A scripted,
                  recorded-style session streamed through the same loop and recorder as a real run.
                  Tools execute for real in your browser; no API key, no network calls.
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="text-[11px] text-subtle">Speed</span>
                  <Tabs
                    size="sm"
                    label="Simulation speed"
                    value={String(s.speed) as '1' | '2' | '4'}
                    onChange={(v) => s.set({ speed: Number(v) as 1 | 2 | 4 })}
                    items={[
                      { id: '1', label: '1×' },
                      { id: '2', label: '2×' },
                      { id: '4', label: '4×' },
                    ]}
                  />
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="live"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
            >
              <Field
                label="Anthropic API key"
                htmlFor={ids.key}
                hint={
                  <span className="flex items-start gap-1.5">
                    <Lock className="mt-px size-3 shrink-0 text-kind-tool_result" />
                    <span>
                      Your key stays in this browser tab (sessionStorage, cleared when the tab
                      closes) and is sent only to{' '}
                      <span className="font-mono">api.anthropic.com</span>. It is never bundled,
                      logged or sent anywhere else.
                    </span>
                  </span>
                }
              >
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <input
                      id={ids.key}
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => onApiKeyChange(e.target.value.trim())}
                      placeholder="sk-ant-…"
                      autoComplete="off"
                      spellCheck={false}
                      data-1p-ignore
                      className={cn(inputClass, 'h-8.5 pr-9 font-mono text-[12.5px]')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? 'Hide API key' : 'Show API key'}
                      className="absolute inset-y-0 right-0 flex w-9 cursor-pointer items-center justify-center text-subtle hover:text-fg [&_svg]:size-3.5"
                    >
                      {showKey ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                  {apiKey && (
                    <Button variant="ghost" onClick={() => onApiKeyChange('')}>
                      Forget
                    </Button>
                  )}
                </div>
                {apiKey && !keyOk && (
                  <p className="text-[11.5px] text-kind-tool_call">
                    That does not look like an Anthropic key (sk-ant-…). You can still try it.
                  </p>
                )}
              </Field>
            </motion.div>
          )}
        </AnimatePresence>

        <Field label={demo ? 'Task (scripted)' : 'Task'} htmlFor={ids.prompt}>
          <textarea
            id={ids.prompt}
            value={demo ? DEMO_PROMPT : s.prompt}
            readOnly={demo}
            onChange={(e) => s.set({ prompt: e.target.value })}
            rows={3}
            maxLength={8000}
            placeholder="Describe a task for the agent…"
            className={cn(inputClass, 'resize-y py-2 leading-relaxed', demo && 'text-muted')}
          />
          {!demo && (
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_PROMPTS.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => s.set({ prompt: ex.prompt })}
                  className={cn(
                    'h-6 cursor-pointer rounded-full border px-2.5 text-[11.5px] focus-ring transition-colors',
                    s.prompt === ex.prompt
                      ? 'border-accent/40 bg-accent/12 text-accent'
                      : 'border-line bg-surface-2/60 text-muted hover:border-line-strong hover:text-fg',
                  )}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          )}
        </Field>

        <div className="grid grid-cols-1 gap-4 @md:grid-cols-[1.3fr_1fr_auto]">
          <Field label="Model" htmlFor={ids.model}>
            <select
              id={ids.model}
              value={s.model}
              onChange={(e) => s.set({ model: e.target.value })}
              className={cn(inputClass, 'h-8.5 cursor-pointer pr-8')}
            >
              {LIVE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · {m.hint}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Effort">
            <Tabs
              label="Effort"
              value={s.effort}
              onChange={(effort) => s.set({ effort })}
              className="w-full [&>button]:flex-1 [&>button]:justify-center"
              items={EFFORTS.map((e) => ({
                id: e,
                label: e[0]!.toUpperCase() + e.slice(1),
                disabled: demo,
              }))}
            />
          </Field>
          <Field label="Max turns" htmlFor={ids.iter}>
            <input
              id={ids.iter}
              type="number"
              min={1}
              max={20}
              value={s.maxIterations}
              onChange={(e) => {
                const n = Math.round(Number(e.target.value))
                if (Number.isFinite(n)) s.set({ maxIterations: Math.min(20, Math.max(1, n)) })
              }}
              className={cn(inputClass, 'h-8.5 w-full font-mono tabular-nums @md:w-20')}
            />
          </Field>
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-[10.5px] font-semibold tracking-wider text-subtle uppercase">
            Tools{' '}
            <span className="font-normal tracking-normal normal-case">· run in your browser</span>
          </legend>
          <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
            {TOOLS.map((tool) => {
              const Icon = TOOL_ICONS[tool.name]
              const on = demo || s.tools.includes(tool.name)
              return (
                <button
                  key={tool.name}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  disabled={demo}
                  onClick={() =>
                    s.set({
                      tools: on ? s.tools.filter((t) => t !== tool.name) : [...s.tools, tool.name],
                    })
                  }
                  className={cn(
                    'group flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left focus-ring transition-[background-color,border-color] disabled:cursor-default',
                    on
                      ? 'border-kind-tool_call/35 bg-kind-tool_call/8'
                      : 'border-line bg-surface/60 hover:border-line-strong',
                  )}
                >
                  <span
                    className={cn(
                      'mt-px flex size-6 shrink-0 items-center justify-center rounded-md border [&_svg]:size-3.5',
                      on
                        ? 'border-kind-tool_call/40 bg-kind-tool_call/15 text-kind-tool_call'
                        : 'border-line bg-surface-2 text-subtle',
                    )}
                  >
                    <Icon />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="font-mono text-[12px] font-medium text-fg">{tool.name}</span>
                      <span
                        className={cn(
                          'ml-auto size-1.5 rounded-full transition-colors',
                          on ? 'bg-kind-tool_call' : 'bg-line-strong',
                        )}
                        aria-hidden
                      />
                    </span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-subtle">
                      {tool.blurb}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>
      </div>

      <footer className="flex items-center gap-3 border-t border-line bg-surface/40 px-4 py-3">
        <p className="min-w-0 flex-1 truncate text-[11.5px] text-subtle">
          {demo ? (
            <>Replays a recorded-style session with genuine tool results.</>
          ) : apiKey ? (
            <>
              <Kbd>{formatShortcut('mod+enter')}</Kbd> to run · billed to your Anthropic account
            </>
          ) : (
            <>Paste your API key to run a real agent.</>
          )}
        </p>
        {runButton}
      </footer>
    </motion.section>
  )
}
