import type { Step } from '@/core/trace/schema'
import { pairToolSteps, sortSteps, stepEndMs } from '@/core/trace/utils'

/**
 * Swimlane layout for agent runs.
 *
 * - One horizontal lane per agent. Lanes are ordered depth-first along the spawn tree
 *   (orchestrator first, each subagent right below the agent that spawned it).
 * - x is "compressed time": steps keep their chronological order across lanes
 *   (a step never sits left of a step that started strictly before it), but idle time
 *   is squeezed out, so parallel subagents line up in the same columns.
 * - Within a lane steps never overlap; a tool result directly following its call is
 *   packed tight to the call so the pair reads as one unit.
 * - Cross-lane causality (spawning call -> subagent start) is shifted right enough
 *   for the connector to read.
 *
 * Pure and deterministic; memoize it per trace (see `getGraphLayout`).
 */

export const NODE_W = 248
export const NODE_H = 86
export const GATE_W = 176
export const GAP = 48
export const PAIR_GAP = 26
export const LANE_PAD_TOP = 40
export const LANE_PAD_BOTTOM = 18
export const MARGIN_X = 80
/** Extra room before a step that follows a long idle wait (shows the wait label). */
export const IDLE_EXTRA = 56
export const IDLE_MS = 2000
export const SPAWN_SHIFT = NODE_W / 2 + 40
export const REGION_PAD_X = 14
export const REGION_INSET_Y = 8

export type EdgeKind = 'flow' | 'pair' | 'spawn' | 'join'

export interface LaneLayout {
  index: number
  agent: string
  /** Nesting depth in the spawn tree (0 = root agent). */
  depth: number
  y: number
  height: number
  /** Node ids in this lane, left to right. */
  nodeIds: string[]
  model?: string
}

export interface NodeLayout {
  id: string
  step: Step
  /** Index in chronological order (matches `Timeline.steps`). */
  index: number
  lane: number
  x: number
  y: number
  width: number
  height: number
  /** Id of the region (subagent_start id) this step belongs to, if any. */
  regionId?: string
  /** For tool calls/results: the paired step id. */
  pairId?: string
}

export interface EdgeLayout {
  id: string
  source: string
  target: string
  kind: EdgeKind
  /** SVG path in flow coordinates. */
  path: string
  sourceIndex: number
  targetIndex: number
  /** Approximate path length in px (drives pulse speed). */
  length: number
  /** Optional label (e.g. idle time on long waits) and its anchor. */
  label?: string
  labelX?: number
  labelY?: number
}

export interface RegionLayout {
  /** The subagent_start step id. */
  id: string
  agent: string
  depth: number
  x: number
  y: number
  width: number
  height: number
  startIndex: number
  /** Index of the subagent_end step, or -1 when the run never finished. */
  endIndex: number
  /** All steps of this subagent invocation (start, body, end). */
  stepIds: string[]
  /** The orchestrator step that spawned it (parent of the start), if any. */
  spawnId?: string
  /** The tool result that delivered the subagent's output back, if any. */
  joinId?: string
}

export interface GraphLayout {
  nodes: NodeLayout[]
  edges: EdgeLayout[]
  lanes: LaneLayout[]
  regions: RegionLayout[]
  width: number
  height: number
  nodeById: Map<string, NodeLayout>
  /** Hover relations: step id -> ids that should light up with it. */
  related: Map<string, Set<string>>
}

/* ---------------------------------------------------------------- helpers */

export function nodeWidth(step: Pick<Step, 'kind'>): number {
  return step.kind === 'subagent_start' || step.kind === 'subagent_end' ? GATE_W : NODE_W
}

function laneHeight(): number {
  return LANE_PAD_TOP + NODE_H + LANE_PAD_BOTTOM
}

const r = (n: number) => Math.round(n * 10) / 10

/** Cubic connector leaving `a` along `da` and entering `b` against `db`. */
function connector(
  ax: number,
  ay: number,
  da: [number, number],
  bx: number,
  by: number,
  db: [number, number],
): { path: string; length: number } {
  const dist = Math.hypot(bx - ax, by - ay)
  const k = Math.max(28, Math.min(120, dist * 0.45))
  const c1x = ax + da[0] * k
  const c1y = ay + da[1] * k
  const c2x = bx + db[0] * k
  const c2y = by + db[1] * k
  return {
    path: `M${r(ax)},${r(ay)} C${r(c1x)},${r(c1y)} ${r(c2x)},${r(c2y)} ${r(bx)},${r(by)}`,
    length: dist * 1.15,
  }
}

function formatGap(ms: number): string {
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}s`
  const m = Math.floor(ms / 60_000)
  const s = Math.round((ms % 60_000) / 1000)
  return `${m}m ${s}s`
}

/* ----------------------------------------------------------------- layout */

export function layoutTrace(input: readonly Step[]): GraphLayout {
  const steps = sortSteps(input)
  const byId = new Map(steps.map((s) => [s.id, s]))
  const pairs = pairToolSteps(steps) // call id -> result step
  const pairOf = new Map<string, string>()
  for (const [callId, result] of pairs) {
    pairOf.set(callId, result.id)
    pairOf.set(result.id, callId)
  }

  /* -------- agent tree & lane order */
  const firstSeen = new Map<string, number>()
  steps.forEach((s, i) => {
    if (!firstSeen.has(s.agent)) firstSeen.set(s.agent, i)
  })
  const parentAgent = new Map<string, string>()
  for (const s of steps) {
    if (s.kind !== 'subagent_start' || parentAgent.has(s.agent)) continue
    const p = s.parentId ? byId.get(s.parentId) : undefined
    if (p && p.agent !== s.agent) parentAgent.set(s.agent, p.agent)
  }
  // Guard against cycles (a -> b -> a): drop the edge that closes the loop.
  for (const agent of [...parentAgent.keys()]) {
    const seen = new Set([agent])
    let cur = parentAgent.get(agent)
    while (cur !== undefined) {
      if (seen.has(cur)) {
        parentAgent.delete(agent)
        break
      }
      seen.add(cur)
      cur = parentAgent.get(cur)
    }
  }
  const agents = [...firstSeen.keys()]
  const childrenOf = new Map<string | undefined, string[]>()
  for (const a of agents) {
    const p = parentAgent.get(a)
    const list = childrenOf.get(p) ?? []
    list.push(a)
    childrenOf.set(p, list)
  }
  const order: { agent: string; depth: number }[] = []
  const visit = (agent: string, depth: number) => {
    order.push({ agent, depth })
    for (const c of childrenOf.get(agent) ?? []) visit(c, depth + 1)
  }
  for (const root of childrenOf.get(undefined) ?? []) visit(root, 0)

  const lanes: LaneLayout[] = []
  const laneOf = new Map<string, number>()
  let y = 0
  for (const { agent, depth } of order) {
    const index = lanes.length
    laneOf.set(agent, index)
    const model = steps.find((s) => s.agent === agent && s.model)?.model
    lanes.push({ index, agent, depth, y, height: laneHeight(), nodeIds: [], model })
    y += laneHeight()
  }

  /* -------- x placement */
  const nodes: NodeLayout[] = []
  const nodeById = new Map<string, NodeLayout>()
  const laneNext = new Array<number>(lanes.length).fill(MARGIN_X)
  const laneLast = new Array<NodeLayout | undefined>(lanes.length)
  // Max left edge of steps that started strictly before the current start time.
  let floorX = MARGIN_X
  let groupStart = -Infinity
  let groupMax = MARGIN_X

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!
    if (step.startMs > groupStart) {
      floorX = Math.max(floorX, groupMax)
      groupStart = step.startMs
    }
    const lane = laneOf.get(step.agent)!
    const prev = laneLast[lane]
    let x = Math.max(laneNext[lane]!, floorX)
    // Pack a result tight against its call.
    if (prev && step.kind === 'tool_result' && pairOf.get(step.id) === prev.id) {
      x = Math.max(prev.x + prev.width + PAIR_GAP, floorX)
    }
    if (prev && step.startMs - stepEndMs(prev.step) >= IDLE_MS) {
      x = Math.max(x, prev.x + prev.width + GAP + IDLE_EXTRA)
    }
    const parent = step.parentId ? nodeById.get(step.parentId) : undefined
    if (parent && parent.lane !== lane) x = Math.max(x, parent.x + SPAWN_SHIFT)

    const width = nodeWidth(step)
    const node: NodeLayout = {
      id: step.id,
      step,
      index: i,
      lane,
      x,
      y: lanes[lane]!.y + LANE_PAD_TOP,
      width,
      height: NODE_H,
      pairId: pairOf.get(step.id),
    }
    nodes.push(node)
    nodeById.set(step.id, node)
    lanes[lane]!.nodeIds.push(step.id)
    laneNext[lane] = x + width + GAP
    laneLast[lane] = node
    groupMax = Math.max(groupMax, x)
  }

  /* -------- regions (one per subagent invocation) */
  const regionOf = new Map<string, string>() // step id -> region id
  const nearestRegion = (s: Step): string | undefined => {
    const cached = regionOf.get(s.id)
    if (cached !== undefined) return cached || undefined
    let cur: Step | undefined = s
    let guard = 0
    while (cur && guard++ < 256) {
      if (cur.kind === 'subagent_start' && cur.agent === s.agent) {
        regionOf.set(s.id, cur.id)
        return cur.id
      }
      cur = cur.parentId ? byId.get(cur.parentId) : undefined
    }
    regionOf.set(s.id, '')
    return undefined
  }
  const regions: RegionLayout[] = []
  const regionById = new Map<string, RegionLayout>()
  for (const node of nodes) {
    if (node.step.kind !== 'subagent_start') continue
    const spawn = node.step.parentId ? byId.get(node.step.parentId) : undefined
    const region: RegionLayout = {
      id: node.id,
      agent: node.step.agent,
      depth: lanes[node.lane]!.depth,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      startIndex: node.index,
      endIndex: -1,
      stepIds: [],
      spawnId: spawn?.id,
      joinId: spawn ? pairOf.get(spawn.id) : undefined,
    }
    regions.push(region)
    regionById.set(node.id, region)
  }
  if (regions.length) {
    // Steps without a parent chain to a start (e.g. hand-written traces) join the open
    // region of their agent.
    const openByAgent = new Map<string, RegionLayout>()
    for (const node of nodes) {
      let rid = nearestRegion(node.step)
      if (node.step.kind === 'subagent_start') {
        rid = node.id
        openByAgent.set(node.step.agent, regionById.get(rid)!)
      } else if (!rid) {
        rid = openByAgent.get(node.step.agent)?.id
      }
      if (!rid) continue
      const region = regionById.get(rid)!
      node.regionId = rid
      region.stepIds.push(node.id)
      if (node.step.kind === 'subagent_end') {
        region.endIndex = node.index
        openByAgent.delete(node.step.agent)
      }
    }
    // Geometry: horizontal extent of own steps; vertical extent covers own lane plus
    // nested regions' lanes (descendant lanes follow depth-first, so they are contiguous).
    const sorted = [...regions].sort((a, b) => b.depth - a.depth) // children first
    for (const region of sorted) {
      let minX = Infinity
      let maxX = -Infinity
      for (const id of region.stepIds) {
        const n = nodeById.get(id)!
        minX = Math.min(minX, n.x)
        maxX = Math.max(maxX, n.x + n.width)
      }
      const lane = lanes[laneOf.get(region.agent)!]!
      let top = lane.y + REGION_INSET_Y
      let bottom = lane.y + lane.height - REGION_INSET_Y
      for (const other of regions) {
        if (other === region || other.depth <= region.depth || !other.width) continue
        // Nested if the other region's spawn chain leads into this region.
        const spawnNode = other.spawnId ? nodeById.get(other.spawnId) : undefined
        if (spawnNode?.regionId !== region.id && !isDescendantRegion(other, region)) continue
        minX = Math.min(minX, other.x - REGION_PAD_X)
        maxX = Math.max(maxX, other.x + other.width + REGION_PAD_X)
        top = Math.min(top, other.y - REGION_INSET_Y)
        bottom = Math.max(bottom, other.y + other.height + REGION_INSET_Y)
      }
      region.x = minX - REGION_PAD_X
      region.width = maxX - minX + REGION_PAD_X * 2
      region.y = top
      region.height = bottom - top
    }
  }
  function isDescendantRegion(child: RegionLayout, ancestor: RegionLayout, guard = 0): boolean {
    const spawnNode = child.spawnId ? nodeById.get(child.spawnId) : undefined
    const parentRegion = spawnNode?.regionId ? regionById.get(spawnNode.regionId) : undefined
    if (!parentRegion || guard > 32) return false
    return parentRegion === ancestor || isDescendantRegion(parentRegion, ancestor, guard + 1)
  }

  /* -------- edges */
  const edges: EdgeLayout[] = []
  const edgeIds = new Set<string>()
  const addEdge = (
    kind: EdgeKind,
    a: NodeLayout,
    b: NodeLayout,
    geo: { path: string; length: number },
    label?: { text: string; x: number; y: number },
  ) => {
    const id = `${kind}:${a.id}->${b.id}`
    if (edgeIds.has(id)) return
    edgeIds.add(id)
    edges.push({
      id,
      source: a.id,
      target: b.id,
      kind,
      path: geo.path,
      length: geo.length,
      sourceIndex: a.index,
      targetIndex: b.index,
      ...(label ? { label: label.text, labelX: label.x, labelY: label.y } : {}),
    })
  }
  const midY = (n: NodeLayout) => n.y + n.height / 2

  // Lane flow: consecutive steps in the same lane.
  for (const lane of lanes) {
    for (let i = 1; i < lane.nodeIds.length; i++) {
      const a = nodeById.get(lane.nodeIds[i - 1]!)!
      const b = nodeById.get(lane.nodeIds[i]!)!
      // Separate invocations of the same subagent are not one flow.
      if (a.step.kind === 'subagent_end' && b.step.kind === 'subagent_start') continue
      const ax = a.x + a.width
      const bx = b.x
      const geo = { path: `M${r(ax)},${r(midY(a))} L${r(bx)},${r(midY(b))}`, length: bx - ax }
      const isPair = pairOf.get(a.id) === b.id && a.step.kind === 'tool_call'
      const idle = b.step.startMs - stepEndMs(a.step)
      const label =
        !isPair && (idle >= IDLE_MS || (bx - ax > GAP * 3 && idle >= 1000))
          ? { text: `idle ${formatGap(idle)}`, x: (ax + bx) / 2, y: midY(a) }
          : undefined
      addEdge(isPair ? 'pair' : 'flow', a, b, geo, label)
    }
  }

  // Non-adjacent tool pairs: an arc over the lane (skip spawn calls, whose join edge
  // already tells that story).
  const spawnIds = new Set(regions.map((g) => g.spawnId).filter(Boolean) as string[])
  for (const [callId, result] of pairs) {
    const a = nodeById.get(callId)
    const b = nodeById.get(result.id)
    if (!a || !b || spawnIds.has(callId) || edgeIds.has(`pair:${a.id}->${b.id}`)) continue
    if (a.lane === b.lane) {
      const ax = a.x + a.width * 0.72
      const bx = b.x + b.width * 0.28
      const h = Math.min(LANE_PAD_TOP - 8, 18 + (bx - ax) * 0.08)
      addEdge('pair', a, b, {
        path: `M${r(ax)},${a.y} C${r(ax)},${r(a.y - h)} ${r(bx)},${r(b.y - h)} ${r(bx)},${b.y}`,
        length: bx - ax + h * 2,
      })
    } else {
      const down = b.y > a.y
      addEdge(
        'pair',
        a,
        b,
        connector(
          a.x + a.width / 2,
          down ? a.y + a.height : a.y,
          [0, down ? 1 : -1],
          b.x,
          midY(b),
          [-1, 0],
        ),
      )
    }
  }

  // Spawn (call -> subagent start) and join (subagent end -> call result).
  for (const region of regions) {
    const start = nodeById.get(region.id)!
    const spawn = region.spawnId ? nodeById.get(region.spawnId) : undefined
    if (spawn && spawn.lane !== start.lane) {
      const down = start.y > spawn.y
      addEdge(
        'spawn',
        spawn,
        start,
        connector(
          spawn.x + spawn.width / 2,
          down ? spawn.y + spawn.height : spawn.y,
          [0, down ? 1 : -1],
          start.x,
          midY(start),
          [-1, 0],
        ),
      )
    }
    const endId = region.endIndex >= 0 ? steps[region.endIndex]!.id : undefined
    const end = endId ? nodeById.get(endId) : undefined
    const join = region.joinId ? nodeById.get(region.joinId) : undefined
    if (end && join && join.lane !== end.lane) {
      const up = join.y < end.y
      addEdge(
        'join',
        end,
        join,
        connector(
          end.x + end.width,
          midY(end),
          [1, 0],
          join.x + join.width / 2,
          up ? join.y + join.height : join.y,
          [0, up ? 1 : -1],
        ),
      )
    }
  }

  // Any other cross-lane parent link (e.g. imported traces without subagent markers).
  for (const node of nodes) {
    const parent = node.step.parentId ? nodeById.get(node.step.parentId) : undefined
    if (!parent || parent.lane === node.lane) continue
    if (edgeIds.has(`spawn:${parent.id}->${node.id}`) || pairOf.get(node.id) === parent.id) continue
    if (node.step.kind !== 'subagent_start' && node.regionId) continue
    const down = node.y > parent.y
    addEdge(
      'spawn',
      parent,
      node,
      connector(
        parent.x + parent.width / 2,
        down ? parent.y + parent.height : parent.y,
        [0, down ? 1 : -1],
        node.x,
        midY(node),
        [-1, 0],
      ),
    )
  }

  /* -------- hover relations */
  const related = new Map<string, Set<string>>()
  const relate = (ids: (string | undefined)[]) => {
    const set = ids.filter((x): x is string => !!x && nodeById.has(x))
    for (const id of set) {
      const cur = related.get(id) ?? new Set<string>()
      for (const other of set) if (other !== id) cur.add(other)
      related.set(id, cur)
    }
  }
  for (const [callId, result] of pairs) relate([callId, result.id])
  for (const region of regions) {
    const endId = region.endIndex >= 0 ? steps[region.endIndex]!.id : undefined
    relate([region.id, endId, region.spawnId, region.joinId])
  }

  const width = nodes.reduce((m, n) => Math.max(m, n.x + n.width), 0) + MARGIN_X
  const height = y
  return { nodes, edges, lanes, regions, width, height, nodeById, related }
}

/* ---------------------------------------------------------------- memo */

const cache = new WeakMap<readonly Step[], GraphLayout>()

/** Layout memoized per steps array (e.g. `timeline.steps`, which is immutable). */
export function getGraphLayout(steps: readonly Step[]): GraphLayout {
  let layout = cache.get(steps)
  if (!layout) {
    layout = layoutTrace(steps)
    cache.set(steps, layout)
  }
  return layout
}

/* ---------------------------------------------------------- navigation */

export type NavDirection = 'left' | 'right' | 'up' | 'down' | 'first' | 'last'

/**
 * Keyboard navigation target from `fromId`: left/right walk the lane, up/down jump to
 * the horizontally nearest node of the adjacent non-empty lane, first/last go to the
 * chronological ends.
 */
export function navigate(
  layout: GraphLayout,
  fromId: string | null,
  dir: NavDirection,
): string | null {
  const { nodes, lanes, nodeById } = layout
  if (!nodes.length) return null
  if (dir === 'first') return nodes[0]!.id
  if (dir === 'last') return nodes[nodes.length - 1]!.id
  const from = fromId ? nodeById.get(fromId) : undefined
  if (!from) return nodes[0]!.id
  const lane = lanes[from.lane]!
  const pos = lane.nodeIds.indexOf(from.id)
  if (dir === 'left') return lane.nodeIds[pos - 1] ?? from.id
  if (dir === 'right') return lane.nodeIds[pos + 1] ?? from.id
  const step = dir === 'up' ? -1 : 1
  const cx = from.x + from.width / 2
  for (let l = from.lane + step; l >= 0 && l < lanes.length; l += step) {
    const ids = lanes[l]!.nodeIds
    if (!ids.length) continue
    let best = ids[0]!
    let bestD = Infinity
    for (const id of ids) {
      const n = nodeById.get(id)!
      const d = Math.abs(n.x + n.width / 2 - cx)
      if (d < bestD) {
        bestD = d
        best = id
      }
    }
    return best
  }
  return from.id
}
