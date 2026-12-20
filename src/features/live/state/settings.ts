import { z } from 'zod'
import { create } from 'zustand'
import { TOOL_NAMES } from '../tools/registry'
import type { RunMode } from './liveStore'

export const LIVE_MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', hint: 'Most capable' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', hint: 'Balanced' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', hint: 'Fastest' },
] as const

export const EFFORTS = ['low', 'medium', 'high'] as const

const settingsSchema = z.object({
  mode: z.enum(['demo', 'live']).catch('demo'),
  prompt: z.string().max(8_000).catch(''),
  model: z.enum(LIVE_MODELS.map((m) => m.id) as [string, ...string[]]).catch('claude-opus-5-5'),
  effort: z.enum(EFFORTS).catch('medium'),
  maxIterations: z.number().int().min(1).max(20).catch(8),
  tools: z.array(z.enum(TOOL_NAMES as [string, ...string[]])).catch([...TOOL_NAMES]),
  speed: z.union([z.literal(1), z.literal(2), z.literal(4)]).catch(1),
})
export type LiveSettings = z.infer<typeof settingsSchema>

export const DEFAULT_PROMPT =
  'How many seconds are there in a leap year, and what is that number in hexadecimal? Then check our notes for one tip on prompt caching for agents.'

const STORAGE_KEY = 'ats:live:settings:v1'

function load(): LiveSettings {
  let raw: unknown
  try {
    raw = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '{}')
  } catch {
    raw = {}
  }
  const parsed = settingsSchema.parse(raw && typeof raw === 'object' ? raw : {})
  // Every visit starts in demo mode: a live run is an explicit choice.
  return { ...parsed, mode: 'demo' as RunMode, prompt: parsed.prompt || DEFAULT_PROMPT }
}

interface SettingsState extends LiveSettings {
  set: (patch: Partial<LiveSettings>) => void
}

export const useLiveSettings = create<SettingsState>()((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch)
    const { set: _set, ...rest } = { ...get() }
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(rest))
    } catch {
      /* storage disabled */
    }
  },
}))
