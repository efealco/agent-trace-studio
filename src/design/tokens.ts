import {
  AlertTriangle,
  Bot,
  Brain,
  CornerDownRight,
  GitBranch,
  GitMerge,
  User,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { StepKind } from '@/core/trace/schema'

/**
 * Step-kind color system. Use these everywhere a step kind is shown so the
 * whole studio reads as one system. The raw color is a CSS variable
 * (`var(--kind-tool_call)`) for canvas/SVG use; class strings are spelled out
 * in full so Tailwind can see them.
 */
export type KindColor =
  'user' | 'assistant' | 'thinking' | 'tool_call' | 'tool_result' | 'error' | 'subagent'

export interface StepKindMeta {
  label: string
  /** Short label for dense UIs. */
  short: string
  color: KindColor
  icon: LucideIcon
  /** CSS color value, e.g. for SVG `fill` or canvas. */
  cssVar: string
  /** Text color class. */
  text: string
  /** Tinted background class. */
  bg: string
  /** Solid background (dots, bars). */
  solid: string
  /** Border class. */
  border: string
  /** Ring class used for selection highlights. */
  ring: string
}

const make = (
  color: KindColor,
  label: string,
  short: string,
  icon: LucideIcon,
  classes: Pick<StepKindMeta, 'text' | 'bg' | 'solid' | 'border' | 'ring'>,
): StepKindMeta => ({ color, label, short, icon, cssVar: `var(--kind-${color})`, ...classes })

const subagentClasses = {
  text: 'text-kind-subagent',
  bg: 'bg-kind-subagent/12',
  solid: 'bg-kind-subagent',
  border: 'border-kind-subagent/35',
  ring: 'ring-kind-subagent/60',
}

export const STEP_KIND_META: Record<StepKind, StepKindMeta> = {
  user: make('user', 'User', 'User', User, {
    text: 'text-kind-user',
    bg: 'bg-kind-user/12',
    solid: 'bg-kind-user',
    border: 'border-kind-user/35',
    ring: 'ring-kind-user/60',
  }),
  assistant: make('assistant', 'Assistant', 'Reply', Bot, {
    text: 'text-kind-assistant',
    bg: 'bg-kind-assistant/12',
    solid: 'bg-kind-assistant',
    border: 'border-kind-assistant/35',
    ring: 'ring-kind-assistant/60',
  }),
  thinking: make('thinking', 'Thinking', 'Think', Brain, {
    text: 'text-kind-thinking',
    bg: 'bg-kind-thinking/12',
    solid: 'bg-kind-thinking',
    border: 'border-kind-thinking/35',
    ring: 'ring-kind-thinking/60',
  }),
  tool_call: make('tool_call', 'Tool call', 'Call', Wrench, {
    text: 'text-kind-tool_call',
    bg: 'bg-kind-tool_call/12',
    solid: 'bg-kind-tool_call',
    border: 'border-kind-tool_call/35',
    ring: 'ring-kind-tool_call/60',
  }),
  tool_result: make('tool_result', 'Tool result', 'Result', CornerDownRight, {
    text: 'text-kind-tool_result',
    bg: 'bg-kind-tool_result/12',
    solid: 'bg-kind-tool_result',
    border: 'border-kind-tool_result/35',
    ring: 'ring-kind-tool_result/60',
  }),
  error: make('error', 'Error', 'Error', AlertTriangle, {
    text: 'text-kind-error',
    bg: 'bg-kind-error/12',
    solid: 'bg-kind-error',
    border: 'border-kind-error/35',
    ring: 'ring-kind-error/60',
  }),
  subagent_start: make('subagent', 'Subagent start', 'Spawn', GitBranch, subagentClasses),
  subagent_end: make('subagent', 'Subagent end', 'Join', GitMerge, subagentClasses),
}

/** Tool results flagged `isError` render with the error palette. */
export function stepKindMeta(step: { kind: StepKind; tool?: { isError?: boolean } }): StepKindMeta {
  if (step.kind === 'tool_result' && step.tool?.isError) {
    return {
      ...STEP_KIND_META.error,
      label: 'Tool error',
      short: 'Failed',
      icon: STEP_KIND_META.tool_result.icon,
    }
  }
  return STEP_KIND_META[step.kind]
}

/** Stable palette for agents (lanes, legends). Index by agent order. */
export const AGENT_COLORS = [
  'oklch(0.72 0.16 290)',
  'oklch(0.78 0.13 200)',
  'oklch(0.8 0.15 80)',
  'oklch(0.75 0.16 340)',
  'oklch(0.78 0.15 150)',
  'oklch(0.72 0.16 30)',
] as const

export function agentColor(index: number): string {
  return AGENT_COLORS[((index % AGENT_COLORS.length) + AGENT_COLORS.length) % AGENT_COLORS.length]!
}

/** Motion presets (respecting reduced motion is handled by MotionConfig in the app shell). */
export const spring = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const
export const easeOut = [0.16, 1, 0.3, 1] as const
