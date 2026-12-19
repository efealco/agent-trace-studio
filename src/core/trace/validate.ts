import type { z } from 'zod'
import { traceSchema, type Trace } from './schema'

export type ValidationResult = { ok: true; trace: Trace } | { ok: false; errors: string[] }

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length ? issue.path.join('.') : '(root)'
    return `${path}: ${issue.message}`
  })
}

/** Validate unknown data against the normalized trace schema. Never throws. */
export function validateTrace(data: unknown): ValidationResult {
  const result = traceSchema.safeParse(data)
  if (result.success) return { ok: true, trace: result.data }
  return { ok: false, errors: formatIssues(result.error) }
}

/** Validate and return the trace, throwing a readable error on failure. */
export function parseTrace(data: unknown): Trace {
  const result = validateTrace(data)
  if (!result.ok) throw new Error(`Invalid trace:\n${result.errors.join('\n')}`)
  return result.trace
}
