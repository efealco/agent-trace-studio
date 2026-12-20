import type { ComponentType } from 'react'
import {
  BarChart3,
  FileJson,
  GanttChartSquare,
  GitCompare,
  KeyRound,
  Link2,
  Network,
  PlayCircle,
  type LucideIcon,
} from 'lucide-react'
import { Reveal, SectionHeading } from './Reveal'
import {
  AnalyticsArt,
  CompareArt,
  GraphArt,
  ImportArt,
  LiveArt,
  ReplayArt,
  ShareArt,
  TimelineArt,
} from './FeatureArt'

interface Feature {
  title: string
  body: string
  icon: LucideIcon
  Art: ComponentType
}

const FEATURES: Feature[] = [
  {
    title: 'Replay',
    body: 'Play, pause, step and scrub any run at 0.5×–8×. Tokens, cost and tool calls tally up as it plays.',
    icon: PlayCircle,
    Art: ReplayArt,
  },
  {
    title: 'Graph',
    body: 'The run as a node graph: who called what, where subagents forked and where their results flowed back.',
    icon: Network,
    Art: GraphArt,
  },
  {
    title: 'Timeline',
    body: 'A Gantt lane per agent. Parallel work, idle gaps and slow tools stand out at a glance.',
    icon: GanttChartSquare,
    Art: TimelineArt,
  },
  {
    title: 'Analytics',
    body: 'Where the tokens and dollars went, per model, tool and agent, including what the prompt cache saved.',
    icon: BarChart3,
    Art: AnalyticsArt,
  },
  {
    title: 'Compare',
    body: 'Two runs side by side. Spot where they diverge in steps, latency and cost.',
    icon: GitCompare,
    Art: CompareArt,
  },
  {
    title: 'Live run with your own key',
    body: 'Run an agent against Claude from the browser and watch the trace build in real time. Your key stays in the browser.',
    icon: KeyRound,
    Art: LiveArt,
  },
  {
    title: 'Share via link',
    body: 'Share a run as a link. Whoever opens it lands in the studio on the same trace and view.',
    icon: Link2,
    Art: ShareArt,
  },
  {
    title: 'Import Anthropic transcripts',
    body: 'Drop in a raw Messages API transcript. Text, thinking, tool use, results and cache-aware usage are normalized for you.',
    icon: FileJson,
    Art: ImportArt,
  },
]

export function Features() {
  return (
    <section
      aria-labelledby="features-title"
      id="features"
      className="scroll-mt-20 px-5 py-24 sm:py-32"
    >
      <SectionHeading
        id="features-title"
        eyebrow="Features"
        title="Every lens you need on an agent run"
        description="One trace, many views. Each stays in sync with the same playhead, so a click in one is a jump in all of them."
      />
      <ul className="mx-auto mt-14 grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((f, i) => (
          <li key={f.title}>
            <Reveal delay={(i % 4) * 0.06} className="h-full">
              <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl glass p-5 transition-colors hover:border-line-strong">
                <div
                  className="pointer-events-none absolute -top-16 left-1/2 h-32 w-48 -translate-x-1/2 rounded-full bg-accent/10 opacity-0 blur-3xl transition-opacity duration-500 group-hover:opacity-100"
                  aria-hidden
                />
                <div className="relative -mx-1 mb-4 h-28 rounded-xl border border-line bg-bg/50 p-2">
                  <f.Art />
                </div>
                <h3 className="flex items-center gap-2 text-[15px] font-semibold text-fg">
                  <f.icon className="size-4 shrink-0 text-accent" aria-hidden />
                  {f.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
              </article>
            </Reveal>
          </li>
        ))}
      </ul>
    </section>
  )
}
