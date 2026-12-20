import type { Step } from '@/core/trace/schema'
import { sortSteps } from '@/core/trace/utils'

/** Alignment key: what a step *does* (kind + tool name), ignoring agent names and content. */
export function stepKey(step: Pick<Step, 'kind' | 'tool'>): string {
  return step.tool ? `${step.kind}:${step.tool.name}` : step.kind
}

/**
 * Longest common subsequence alignment. Returns index pairs: [i, j] for a match,
 * [i, null] for an item only in `a`, [null, j] for an item only in `b`, in order.
 */
export function lcsAlign<T>(
  a: readonly T[],
  b: readonly T[],
  key: (x: T) => string,
): [number | null, number | null][] {
  const n = a.length
  const m = b.length
  const ka = a.map(key)
  const kb = b.map(key)
  // dp[i][j] = LCS length of a[i:], b[j:] (flat array, suffix form so backtracking runs forward).
  const w = m + 1
  const dp = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] =
        ka[i] === kb[j]
          ? dp[(i + 1) * w + j + 1]! + 1
          : Math.max(dp[(i + 1) * w + j]!, dp[i * w + j + 1]!)
    }
  }
  const out: [number | null, number | null][] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (ka[i] === kb[j]) {
      out.push([i++, j++])
    } else if (dp[(i + 1) * w + j]! >= dp[i * w + j + 1]!) {
      out.push([i++, null])
    } else {
      out.push([null, j++])
    }
  }
  while (i < n) out.push([i++, null])
  while (j < m) out.push([null, j++])
  return out
}

export type DiffType = 'same' | 'changed' | 'added' | 'removed'

export interface DiffRow {
  type: DiffType
  a?: Step
  b?: Step
  /** Human notes for changed pairs, e.g. "now fails", "3.1× slower". */
  changes: string[]
}

const stable = (v: unknown) => JSON.stringify(v ?? null)

/** What differs between two aligned steps (same kind and tool). */
export function describeChanges(a: Step, b: Step): string[] {
  const out: string[] = []
  const errA = a.kind === 'error' || !!a.tool?.isError
  const errB = b.kind === 'error' || !!b.tool?.isError
  if (errA !== errB) out.push(errB ? 'now fails' : 'now succeeds')
  if (a.kind === 'tool_call' && stable(a.tool?.input) !== stable(b.tool?.input)) {
    out.push('different input')
  }
  const da = a.durationMs
  const db = b.durationMs
  if (Math.abs(db - da) >= 500 && Math.max(da, db) > 0) {
    const ratio = da === 0 ? Infinity : db / da
    if (ratio >= 1.5) out.push(Number.isFinite(ratio) ? `${ratio.toFixed(1)}× slower` : 'slower')
    else if (ratio <= 1 / 1.5) out.push(db === 0 ? 'faster' : `${(da / db).toFixed(1)}× faster`)
  }
  return out
}

/** Align two traces' step sequences and classify each row. */
export function diffSteps(aSteps: readonly Step[], bSteps: readonly Step[]): DiffRow[] {
  const a = sortSteps(aSteps)
  const b = sortSteps(bSteps)
  return lcsAlign(a, b, stepKey).map(([i, j]) => {
    if (i !== null && j !== null) {
      const changes = describeChanges(a[i]!, b[j]!)
      return { type: changes.length ? 'changed' : 'same', a: a[i], b: b[j], changes }
    }
    if (i !== null) return { type: 'removed', a: a[i], changes: [] }
    return { type: 'added', b: b[j!], changes: [] }
  })
}

export function diffCounts(rows: readonly DiffRow[]): Record<DiffType, number> {
  const c: Record<DiffType, number> = { same: 0, changed: 0, added: 0, removed: 0 }
  for (const r of rows) c[r.type]++
  return c
}

export type DiffBlock =
  | { kind: 'row'; row: DiffRow; index: number }
  | { kind: 'collapsed'; start: number; count: number }

/**
 * Fold long runs of unchanged rows, keeping `context` rows around each difference
 * (like a unified diff). Runs in `expanded` (by start index) stay open.
 */
export function foldRows(
  rows: readonly DiffRow[],
  context = 2,
  expanded: ReadonlySet<number> = new Set(),
  minRun = 4,
): DiffBlock[] {
  const out: DiffBlock[] = []
  let i = 0
  while (i < rows.length) {
    if (rows[i]!.type !== 'same') {
      out.push({ kind: 'row', row: rows[i]!, index: i })
      i++
      continue
    }
    let j = i
    while (j < rows.length && rows[j]!.type === 'same') j++
    const lead = i === 0 ? 0 : context
    const trail = j === rows.length ? 0 : context
    const hidden = j - i - lead - trail
    if (hidden >= minRun && !expanded.has(i + lead)) {
      for (let k = i; k < i + lead; k++) out.push({ kind: 'row', row: rows[k]!, index: k })
      out.push({ kind: 'collapsed', start: i + lead, count: hidden })
      for (let k = j - trail; k < j; k++) out.push({ kind: 'row', row: rows[k]!, index: k })
    } else {
      for (let k = i; k < j; k++) out.push({ kind: 'row', row: rows[k]!, index: k })
    }
    i = j
  }
  return out
}

export interface Delta {
  a: number
  b: number
  diff: number
  /** Relative change (b - a) / a; null when a is 0. */
  ratio: number | null
  /** 'better' | 'worse' | 'same' assuming lower is better. */
  verdict: 'better' | 'worse' | 'same'
}

export function delta(a: number, b: number, epsilon = 1e-9): Delta {
  const diff = b - a
  const verdict = Math.abs(diff) <= epsilon ? 'same' : diff < 0 ? 'better' : 'worse'
  return { a, b, diff, ratio: a === 0 ? null : diff / a, verdict }
}
