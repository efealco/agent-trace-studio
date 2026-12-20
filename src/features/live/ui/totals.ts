import type { Trace } from '@/core/trace/schema'
import { costForTrace } from '@/core/pricing/cost'

export interface MeterTotals {
  cost: number
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  turns: number
  toolCalls: number
}

export function meterTotals(trace: Trace): MeterTotals {
  const t: MeterTotals = {
    cost: costForTrace(trace).total,
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    turns: 0,
    toolCalls: 0,
  }
  for (const s of trace.steps) {
    if (s.kind === 'tool_call') t.toolCalls++
    if (!s.usage) continue
    t.turns++
    t.input += s.usage.inputTokens
    t.output += s.usage.outputTokens
    t.cacheRead += s.usage.cacheReadTokens
    t.cacheWrite += s.usage.cacheWriteTokens
  }
  return t
}
