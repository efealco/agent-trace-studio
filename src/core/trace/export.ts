import { SCHEMA_VERSION, type Trace } from './schema'
import { parseTrace } from './validate'

/** Serialize a trace as pretty JSON (validated first, so exports always re-import). */
export function exportTraceJson(trace: Trace, space = 2): string {
  const valid = parseTrace({ ...trace, schemaVersion: SCHEMA_VERSION })
  return JSON.stringify(valid, null, space)
}

export function traceFileName(trace: Pick<Trace, 'id'>): string {
  return `${trace.id.replace(/[^a-z0-9-_]+/gi, '-')}.trace.json`
}

/** Browser-only helper: trigger a download of the trace as JSON. */
export function downloadTrace(trace: Trace): void {
  const blob = new Blob([exportTraceJson(trace)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = traceFileName(trace)
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
