/**
 * Per-model list prices in USD per 1M tokens.
 *
 * Cache writes are billed at 1.25x the input price (5 minute TTL), so they are
 * derived rather than stored. Keep this table the single source of truth.
 */
export interface ModelPrice {
  /** Display name. */
  label: string
  input: number
  output: number
  cacheRead: number
}

export const CACHE_WRITE_MULTIPLIER = 1.25

export const MODEL_PRICES = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5', input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5', input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5', input: 0.1, output: 0.5, cacheRead: 0.005 },
  'claude-fable-5-2': { label: 'Claude Fable 5.2', input: 8, output: 40, cacheRead: 0.2 },
} as const satisfies Record<string, ModelPrice>

export type KnownModel = keyof typeof MODEL_PRICES
