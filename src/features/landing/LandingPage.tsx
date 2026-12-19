import { Link } from 'react-router'
import { motion } from 'motion/react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { STEP_KIND_META } from '@/design'
import { cn } from '@/lib/cn'

/**
 * Placeholder landing page. The landing workstream replaces this with the
 * full marketing page (hero animation, feature tour, etc.).
 */
export default function LandingPage() {
  const kinds = [
    'user',
    'thinking',
    'tool_call',
    'tool_result',
    'assistant',
    'subagent_start',
    'error',
  ] as const
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6">
      <div className="bg-grid absolute inset-0" aria-hidden />
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative flex max-w-2xl flex-col items-center text-center"
      >
        <span className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1 text-xs font-medium text-muted backdrop-blur">
          <Sparkles className="size-3.5 text-accent" /> Observability for Claude agents
        </span>
        <h1 className="text-5xl font-semibold tracking-tight text-fg sm:text-6xl">
          See every step your <span className="text-accent-gradient">agent</span> takes.
        </h1>
        <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
          Replay, debug and compare LLM agent runs: every thought, tool call and result, with
          timing, tokens and cost.
        </p>
        <div className="mt-8 flex items-center gap-3">
          <Link
            to="/studio"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent-gradient px-5 text-[15px] font-medium text-white shadow-[0_10px_30px_-10px_rgb(176_82_245/0.7)] focus-ring transition hover:brightness-110"
          >
            Open the studio <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="mt-12 flex items-center gap-1.5" aria-hidden>
          {kinds.map((k, i) => (
            <motion.span
              key={k}
              initial={{ opacity: 0, scaleX: 0 }}
              animate={{ opacity: 1, scaleX: 1 }}
              transition={{ delay: 0.3 + i * 0.08, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className={cn('h-1.5 origin-left rounded-full', STEP_KIND_META[k].solid)}
              style={{ width: 18 + ((i * 37) % 48) }}
            />
          ))}
        </div>
      </motion.div>
    </div>
  )
}
