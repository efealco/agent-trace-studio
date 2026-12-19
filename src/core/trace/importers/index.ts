import { importAnthropicTranscript, anthropicTranscriptSchema } from './anthropic'
import { traceSchema, type Trace } from '../schema'
import { parseTrace } from '../validate'

export * from './anthropic'

export type DetectedFormat = 'normalized' | 'anthropic' | 'unknown'

export function detectFormat(data: unknown): DetectedFormat {
  if (data && typeof data === 'object' && 'schemaVersion' in data) {
    return traceSchema.safeParse(data).success ? 'normalized' : 'unknown'
  }
  return anthropicTranscriptSchema.safeParse(data).success ? 'anthropic' : 'unknown'
}

/** Import any supported format (normalized JSON or Anthropic transcript). */
export function importAny(data: unknown): Trace {
  const format = detectFormat(data)
  if (format === 'normalized') return parseTrace(data)
  if (format === 'anthropic') return importAnthropicTranscript(data)
  // Re-run the strict parser to surface the most useful error.
  if (data && typeof data === 'object' && 'schemaVersion' in data) return parseTrace(data)
  throw new Error(
    'Unrecognized trace format: expected a normalized trace or an Anthropic transcript',
  )
}

/** Parse a JSON string of any supported format. */
export function importJsonText(text: string): Trace {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    throw new Error(`File is not valid JSON: ${(e as Error).message}`, { cause: e })
  }
  return importAny(data)
}
