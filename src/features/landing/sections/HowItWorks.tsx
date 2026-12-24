import { ArrowRight, Braces, Cpu, LayoutPanelLeft } from 'lucide-react'
import { Fragment } from 'react'
import { Reveal, SectionHeading } from './Reveal'

const SNIPPET = `{
  "id": "s9",
  "agent": "security-reviewer",
  "kind": "tool_call",
  "startMs": 5200,
  "tool": { "name": "bash" },
  "usage": { "inputTokens": 2580 }
}`

const STEPS = [
  {
    icon: Braces,
    title: 'Trace format',
    body: 'One normalized, zod-validated schema: steps with kind, agent, timing, usage and tool I/O. Importers translate raw Anthropic transcripts into it.',
    detail: (
      <pre className="overflow-hidden rounded-lg border border-line bg-bg/70 p-3 font-mono text-[11px] leading-relaxed text-muted">
        <code>
          {SNIPPET.split('\n').map((line, i) => (
            <span key={i} className="block">
              {line.includes('"kind"') ? (
                <>
                  {'  "kind": '}
                  <span className="text-kind-tool_call">"tool_call"</span>,
                </>
              ) : (
                line
              )}
            </span>
          ))}
        </code>
      </pre>
    ),
  },
  {
    icon: Cpu,
    title: 'Playback engine',
    body: 'A virtual clock over a precomputed timeline. Binary-search queries return the visible steps, in-flight steps and running totals at any instant.',
    detail: (
      <div className="space-y-2 rounded-lg border border-line bg-bg/70 p-3 font-mono text-[11px] text-muted">
        {[
          ['cursorAt(t)', 'O(log n)'],
          ['activeStepsAt(t)', 'in flight'],
          ['totalsAt(t)', 'tokens · cost'],
        ].map(([fn, note]) => (
          <div key={fn} className="flex items-center justify-between gap-3">
            <span className="text-fg">{fn}</span>
            <span className="text-subtle">{note}</span>
          </div>
        ))}
        <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-line">
          <span className="absolute inset-y-0 left-0 w-[62%] rounded-full bg-accent-gradient" />
        </div>
      </div>
    ),
  },
  {
    icon: LayoutPanelLeft,
    title: 'Views',
    body: 'Every view subscribes to the same engine, so the playhead, selection and hover stay in sync across list, graph, timeline and analytics.',
    detail: (
      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-line bg-bg/70 p-3 text-[11px] font-medium text-muted">
        {['Steps', 'Graph', 'Timeline', 'Analytics', 'Compare', 'Live'].map((v, i) => (
          <span
            key={v}
            className="flex items-center gap-1.5 rounded-md border border-line bg-surface-2/60 px-2 py-1"
          >
            <span
              className="size-1.5 rounded-full"
              style={{
                background: [
                  'var(--kind-user)',
                  'var(--kind-subagent)',
                  'var(--kind-tool_call)',
                  'var(--kind-tool_result)',
                  'var(--kind-thinking)',
                  'var(--kind-assistant)',
                ][i],
              }}
            />
            {v}
          </span>
        ))}
      </div>
    ),
  },
]

export function HowItWorks() {
  return (
    <section
      aria-labelledby="how-title"
      id="how-it-works"
      className="scroll-mt-20 border-y border-line bg-bg/40 px-5 py-24 sm:py-28"
    >
      <SectionHeading
        id="how-title"
        eyebrow="How it works"
        title="From raw transcript to replay in three layers"
        description="Plain TypeScript at the core, React at the edges. It all runs in your browser; only live runs with your own key call the Anthropic API."
      />
      <ol className="mx-auto mt-14 flex max-w-6xl flex-col items-stretch gap-4 lg:flex-row lg:items-stretch">
        {STEPS.map((s, i) => (
          <Fragment key={s.title}>
            <li className="flex-1">
              <Reveal delay={i * 0.1} className="h-full">
                <div className="flex h-full flex-col gap-4 rounded-2xl glass p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 items-center justify-center rounded-lg border border-accent/30 bg-accent/12 text-accent">
                      <s.icon className="size-4.5" aria-hidden />
                    </span>
                    <span className="font-mono text-xs text-subtle">0{i + 1}</span>
                    <h3 className="text-base font-semibold text-fg">{s.title}</h3>
                  </div>
                  <p className="text-sm leading-relaxed text-muted">{s.body}</p>
                  <div className="mt-auto">{s.detail}</div>
                </div>
              </Reveal>
            </li>
            {i < STEPS.length - 1 && (
              <li aria-hidden className="flex items-center justify-center text-subtle">
                <ArrowRight className="size-5 rotate-90 lg:rotate-0" />
              </li>
            )}
          </Fragment>
        ))}
      </ol>
    </section>
  )
}
