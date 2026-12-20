import type { Step } from '@/core/trace/schema'
import { stepDepths, stepEndMs } from '@/core/trace/utils'

/** Greedy interval packing: each step goes into the first lane that is free when it starts. */
export function packLanes(steps: readonly Step[]): { laneOf: Map<string, number>; lanes: number } {
  const ends: number[] = []
  const laneOf = new Map<string, number>()
  const sorted = [...steps].sort((a, b) => a.startMs - b.startMs)
  for (const s of sorted) {
    let lane = ends.findIndex((end) => end <= s.startMs)
    if (lane === -1) {
      lane = ends.length
      ends.push(0)
    }
    // Instantaneous steps still occupy a sliver so a bar starting at the same time stacks below.
    ends[lane] = Math.max(stepEndMs(s), s.startMs + (s.durationMs === 0 ? 1 : 0))
    laneOf.set(s.id, lane)
  }
  return { laneOf, lanes: Math.max(1, ends.length) }
}

export interface AgentRow {
  agent: string
  /** Index in agent order (stable color). */
  index: number
  /** Subagent nesting depth (indentation). */
  depth: number
  steps: Step[]
  lanes: number
  laneOf: Map<string, number>
  collapsed: boolean
  y: number
  height: number
  startMs: number
  endMs: number
}

export const ROW_PAD = 8
export const LANE_H = 22
export const COLLAPSED_H = 26

export interface TimelineLayout {
  rows: AgentRow[]
  height: number
  /** Vertical placement of each step: top y and bar height. */
  pos: Map<string, { y: number; h: number; row: number }>
}

/** Rows (one per agent, in order of first appearance) with packed lanes and y offsets. */
export function buildLayout(
  steps: readonly Step[],
  collapsed: ReadonlySet<string>,
  laneH = LANE_H,
): TimelineLayout {
  const depths = stepDepths(steps)
  const groups = new Map<string, Step[]>()
  for (const s of steps) {
    const g = groups.get(s.agent) ?? []
    g.push(s)
    groups.set(s.agent, g)
  }
  const rows: AgentRow[] = []
  const pos = new Map<string, { y: number; h: number; row: number }>()
  let y = 0
  let index = 0
  for (const [agent, list] of groups) {
    const isCollapsed = collapsed.has(agent)
    const { laneOf, lanes } = packLanes(list)
    const height = isCollapsed ? COLLAPSED_H : lanes * laneH + ROW_PAD * 2
    const rowIndex = rows.length
    const depth = Math.min(...list.map((s) => depths.get(s.id) ?? 0))
    rows.push({
      agent,
      index: index++,
      depth: Number.isFinite(depth) ? depth : 0,
      steps: list,
      lanes,
      laneOf,
      collapsed: isCollapsed,
      y,
      height,
      startMs: Math.min(...list.map((s) => s.startMs)),
      endMs: Math.max(...list.map(stepEndMs)),
    })
    for (const s of list) {
      if (isCollapsed) pos.set(s.id, { y: y + 7, h: COLLAPSED_H - 14, row: rowIndex })
      else
        pos.set(s.id, {
          y: y + ROW_PAD + (laneOf.get(s.id) ?? 0) * laneH + Math.round(laneH * 0.12),
          h: laneH - 2 * Math.round(laneH * 0.12),
          row: rowIndex,
        })
    }
    y += height
  }
  return { rows, height: y, pos }
}

/** Lane height that fills the available height without making bars chunky. */
export function fitLaneHeight(
  steps: readonly Step[],
  collapsed: ReadonlySet<string>,
  availableHeight: number,
  min = LANE_H,
  max = 34,
): number {
  if (availableHeight <= 0) return min
  const base = buildLayout(steps, collapsed, 1)
  let lanes = 0
  let fixed = 0
  for (const r of base.rows) {
    if (r.collapsed) fixed += COLLAPSED_H
    else {
      lanes += r.lanes
      fixed += ROW_PAD * 2
    }
  }
  if (lanes === 0) return min
  return Math.max(min, Math.min(max, Math.floor((availableHeight - fixed) / lanes)))
}
