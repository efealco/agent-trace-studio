import { motion } from 'motion/react'
import { lazy, Suspense } from 'react'
import { easeOut } from '@/design'
import { GitHubCta, PrimaryCta } from '../sections/Chrome'

/** The visual (sample data, helix layout, SVG + 3D) is its own chunk: the copy never waits for it. */
const HeroVisual = lazy(() => import('./HeroVisual'))

const LEGEND = [
  ['User', 'var(--kind-user)'],
  ['Thinking', 'var(--kind-thinking)'],
  ['Tool call', 'var(--kind-tool_call)'],
  ['Result', 'var(--kind-tool_result)'],
  ['Reply', 'var(--kind-assistant)'],
  ['Subagent', 'var(--kind-subagent)'],
] as const

export function Hero() {
  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[max(640px,min(100svh,920px))] items-end overflow-hidden pt-14 [@media(min-aspect-ratio:23/20)]:items-center"
    >
      <div className="bg-grid absolute inset-0 -z-20 opacity-60" aria-hidden />
      <Suspense fallback={null}>
        <HeroVisual className="-z-10" />
      </Suspense>
      {/* Legibility scrims: left on wide screens, bottom on narrow ones. */}
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_top,var(--bg)_30%,transparent_70%)] [@media(min-aspect-ratio:23/20)]:bg-[linear-gradient(to_right,color-mix(in_oklch,var(--bg)_88%,transparent)_18%,transparent_58%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-bg to-transparent"
        aria-hidden
      />

      <div className="mx-auto w-full max-w-6xl px-5 pt-10 pb-14 [@media(min-aspect-ratio:23/20)]:py-24">
        <div className="max-w-xl">
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: easeOut }}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface/80 px-3 py-1 text-xs font-medium text-muted backdrop-blur"
          >
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-kind-tool_result opacity-60" />
              <span className="relative size-2 rounded-full bg-kind-tool_result" />
            </span>
            Open source · runs entirely in your browser
          </motion.p>
          {/* The headline is the LCP element: it renders at full opacity immediately. */}
          <h1
            id="hero-title"
            className="text-[2.6rem] leading-[1.05] font-semibold tracking-tight text-balance text-fg sm:text-6xl lg:text-[4.1rem]"
          >
            Replay every step your <span className="text-accent-gradient">agent</span> takes.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-pretty text-muted sm:text-lg">
            Agent Trace Studio turns a Claude tool-use loop into a run you can scrub, inspect and
            compare. Every thought, tool call, subagent and result, with timing, tokens and cost.
          </p>
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.1, ease: easeOut }}
            className="mt-9 flex flex-wrap items-center gap-3"
          >
            <PrimaryCta />
            <GitHubCta />
          </motion.div>
          <motion.figure
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.35 }}
            className="mt-12 hidden max-w-md sm:block"
          >
            <figcaption className="text-xs leading-relaxed text-subtle">
              The helix is the <span className="text-muted">multi-agent launch review</span> sample,
              replayed live. Each node is a step; tool calls arc out and back, subagents spiral off
              and merge.
            </figcaption>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5" aria-label="Step kinds">
              {LEGEND.map(([label, color]) => (
                <li key={label} className="flex items-center gap-1.5 text-xs text-muted">
                  <span
                    className="size-2 rounded-full"
                    style={{ background: color, boxShadow: `0 0 10px ${color}` }}
                    aria-hidden
                  />
                  {label}
                </li>
              ))}
            </ul>
          </motion.figure>
        </div>
      </div>
    </section>
  )
}
