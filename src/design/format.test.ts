import { describe, expect, it } from 'vitest'
import {
  formatClock,
  formatCost,
  formatDate,
  formatDuration,
  formatNumber,
  formatPercent,
  formatTokens,
} from './format'
import { formatShortcut } from './shortcut'
import { STEP_KIND_META, agentColor, stepKindMeta } from './tokens'

describe('formatters', () => {
  it('formats numbers and tokens', () => {
    expect(formatNumber(1234)).toBe('1,234')
    expect(formatNumber(12_400, { compact: true })).toBe('12.4K')
    expect(formatNumber(Number.NaN)).toBe('–')
    expect(formatTokens(54_100)).toBe('54.1K tok')
  })
  it('formats cost by magnitude', () => {
    expect(formatCost(0)).toBe('$0.00')
    expect(formatCost(0.0042)).toBe('$0.0042')
    expect(formatCost(0.1643)).toBe('$0.164')
    expect(formatCost(12.4)).toBe('$12.40')
    expect(formatCost(-0.5)).toBe('-$0.500')
    expect(formatCost(Infinity)).toBe('–')
  })
  it('formats durations and clocks', () => {
    expect(formatDuration(850)).toBe('850ms')
    expect(formatDuration(1400)).toBe('1.4s')
    expect(formatDuration(42_000)).toBe('42s')
    expect(formatDuration(125_000)).toBe('2m 05s')
    expect(formatDuration(3_720_000)).toBe('1h 02m')
    expect(formatDuration(-1)).toBe('–')
    expect(formatClock(7300)).toBe('0:07.3')
    expect(formatClock(62_000)).toBe('1:02.0')
    expect(formatClock(605_000)).toBe('10:05')
    expect(formatClock(Number.NaN)).toBe('0:00.0')
  })
  it('formats percent and dates', () => {
    expect(formatPercent(0.123, 1)).toBe('12.3%')
    expect(formatPercent(Number.NaN)).toBe('–')
    expect(formatDate('2026-11-04T10:12:00.000Z')).toMatch(/Nov \d, 2026/)
    expect(formatDate('nope')).toBe('nope')
  })
  it('formats shortcuts', () => {
    expect(formatShortcut('shift+arrowleft')).toEqual(['⇧', '←'])
    expect(formatShortcut('k')).toEqual(['K'])
    expect(formatShortcut('space')).toEqual(['Space'])
  })
})

describe('tokens', () => {
  it('covers every kind and flags tool errors', () => {
    expect(Object.keys(STEP_KIND_META)).toHaveLength(8)
    expect(stepKindMeta({ kind: 'tool_result', tool: { isError: true } }).color).toBe('error')
    expect(stepKindMeta({ kind: 'tool_result' }).color).toBe('tool_result')
    expect(agentColor(-1)).toBe(agentColor(5))
  })
})
