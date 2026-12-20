import type { Step, Trace } from '@/core/trace/schema'
import type { KindColor } from '@/design'
import { pairToolSteps, stepEndMs } from '@/core/trace/utils'

/**
 * Pure geometry for the hero visual: turns a trace into a luminous helix.
 *
 * - The root agent is a helix running along +X; X is (normalized) trace time.
 * - Every step is a node on its agent's strand, colored by step kind.
 * - Tool calls branch out from the strand and arc back in at their result.
 * - Subagents peel off the main helix at their spawn call into smaller,
 *   tighter helices that run alongside it and merge back at the result.
 *
 * No three.js here: the WebGL scene and the static SVG fallback both consume it.
 */

export type Vec3 = [number, number, number]
/** Color keys: the step-kind palette plus a neutral strand tone. */
export type ColorKey = KindColor | 'strand'

export interface HelixNode {
  id: string
  kind: KindColor
  pos: Vec3
  /** Normalized time 0..1 at which the node lights up. */
  t: number
  size: number
  /** 0 = root agent, 1 = subagent. */
  depth: number
}

export interface HelixParticle {
  pos: Vec3
  /** Normalized time at which the pulse reaches this particle. */
  t: number
  color: ColorKey
  size: number
  /** Base brightness multiplier (ghost strand, rungs and arcs are dimmer). */
  weight: number
}

export interface HelixStrand {
  agent: string
  depth: number
  t0: number
  t1: number
  /** Position on the strand at normalized time t (clamped to [t0, t1]). */
  at: (t: number) => Vec3
}

export interface HelixLayout {
  nodes: HelixNode[]
  particles: HelixParticle[]
  strands: HelixStrand[]
  /** Overall extent along X. */
  length: number
}

export interface HelixOptions {
  length?: number
  radius?: number
  turns?: number
  /** Particle density multiplier (1 = desktop default). */
  density?: number
}

const KIND_SIZE: Record<KindColor, number> = {
  user: 0.2,
  assistant: 0.17,
  thinking: 0.14,
  tool_call: 0.12,
  tool_result: 0.12,
  error: 0.16,
  subagent: 0.15,
}

export function kindColorOf(step: Pick<Step, 'kind' | 'tool'>): KindColor {
  if (step.kind === 'subagent_start' || step.kind === 'subagent_end') return 'subagent'
  if (step.kind === 'tool_result' && step.tool?.isError) return 'error'
  return step.kind
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function buildHelixLayout(trace: Trace, opts: HelixOptions = {}): HelixLayout {
  const length = opts.length ?? 16
  const R = opts.radius ?? 1.25
  const turns = opts.turns ?? 2.6
  const density = opts.density ?? 1
  const steps = [...trace.steps].sort((a, b) => a.startMs - b.startMs)
  const duration = Math.max(1, ...steps.map(stepEndMs))
  const norm = (ms: number) => Math.min(1, Math.max(0, ms / duration))
  const xAt = (t: number) => -length / 2 + length * t
  const byId = new Map(steps.map((s) => [s.id, s]))
  const pairs = pairToolSteps(steps)
  const rootAgent = steps[0]?.agent ?? 'agent'

  // ---- strands ----------------------------------------------------------
  const theta0 = -Math.PI / 2
  const mainAt = (t: number): Vec3 => {
    const th = theta0 + Math.PI * 2 * turns * t
    return [xAt(t), R * Math.cos(th), R * Math.sin(th)]
  }
  const ghostAt = (t: number): Vec3 => {
    const th = theta0 + Math.PI + Math.PI * 2 * turns * t
    return [xAt(t), R * Math.cos(th), R * Math.sin(th)]
  }
  const strands = new Map<string, HelixStrand>()
  strands.set(rootAgent, { agent: rootAgent, depth: 0, t0: 0, t1: 1, at: mainAt })

  // Subagents: spawned by a root tool call (parent of subagent_start), merged at its result.
  const subStarts = steps.filter((s) => s.kind === 'subagent_start' && s.agent !== rootAgent)
  const spawnCallIds = new Set<string>()
  subStarts.forEach((start, i) => {
    const call = start.parentId ? byId.get(start.parentId) : undefined
    if (call) spawnCallIds.add(call.id)
    const result = call ? pairs.get(call.id) : undefined
    const own = steps.filter((s) => s.agent === start.agent)
    const tc = norm(call?.startMs ?? start.startMs)
    const tr = norm(result?.startMs ?? Math.max(...own.map(stepEndMs)))
    const phi = Math.PI / 2 + (Math.PI * 2 * i) / Math.max(1, subStarts.length)
    const D = R * 2.25
    const r = R * 0.34
    const cu: Vec3 = [0, Math.cos(phi), Math.sin(phi)]
    const cv: Vec3 = [0, -Math.sin(phi), Math.cos(phi)]
    const span = Math.max(1e-4, tr - tc)
    const at = (tRaw: number): Vec3 => {
      const t = Math.min(tr, Math.max(tc, tRaw))
      const s = (t - tc) / span
      const w = smooth(0, 0.16, s) * (1 - smooth(0.84, 1, s))
      const base = mainAt(t)
      const cy = lerp(base[1], D * cu[1], w)
      const cz = lerp(base[2], D * cu[2], w)
      const th = phi + Math.PI * 2 * 11 * t
      const rr = r * w
      return [
        base[0],
        cy + rr * (Math.cos(th) * cu[1] + Math.sin(th) * cv[1]),
        cz + rr * (Math.cos(th) * cu[2] + Math.sin(th) * cv[2]),
      ]
    }
    strands.set(start.agent, { agent: start.agent, depth: 1, t0: tc, t1: tr, at })
  })
  const strandOf = (s: Step) => strands.get(s.agent) ?? strands.get(rootAgent)!

  // ---- nodes ------------------------------------------------------------
  const nodes: HelixNode[] = steps.map((s) => {
    const strand = strandOf(s)
    const kind = kindColorOf(s)
    const t = norm(s.startMs)
    return {
      id: s.id,
      kind,
      t,
      pos: strand.at(t),
      size: KIND_SIZE[kind] * (strand.depth > 0 ? 0.72 : 1),
      depth: strand.depth,
    }
  })

  // ---- particles --------------------------------------------------------
  const particles: HelixParticle[] = []
  // Strand color follows whatever its agent was doing at the time.
  const kindTimeline = new Map<string, { t: number; kind: KindColor }[]>()
  for (const s of steps) {
    const list = kindTimeline.get(s.agent) ?? []
    list.push({ t: norm(s.startMs), kind: kindColorOf(s) })
    kindTimeline.set(s.agent, list)
  }
  const colorAt = (agent: string, t: number): ColorKey => {
    const list = kindTimeline.get(agent)
    let c: ColorKey = 'strand'
    if (!list) return c
    for (const e of list) {
      if (e.t > t) break
      c = e.kind
    }
    return c
  }

  const sampleStrand = (strand: HelixStrand, count: number, size: number, weight: number) => {
    for (let i = 0; i <= count; i++) {
      const t = lerp(strand.t0, strand.t1, i / count)
      particles.push({ pos: strand.at(t), t, color: colorAt(strand.agent, t), size, weight })
    }
  }
  for (const strand of strands.values()) {
    const n = Math.round((strand.depth === 0 ? 900 : 1300 * (strand.t1 - strand.t0)) * density)
    sampleStrand(strand, Math.max(24, n), strand.depth === 0 ? 1 : 0.8, 1)
  }
  // Ghost strand (the second backbone of the double helix) and rungs at root steps.
  const ghostN = Math.round(560 * density)
  for (let i = 0; i <= ghostN; i++) {
    const t = i / ghostN
    particles.push({ pos: ghostAt(t), t, color: 'strand', size: 0.7, weight: 0.45 })
  }
  for (const node of nodes) {
    if (node.depth !== 0) continue
    const a = node.pos
    const b = ghostAt(node.t)
    const n = 10
    for (let i = 1; i < n; i++) {
      const k = i / n
      particles.push({
        pos: [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)],
        t: node.t,
        color: node.kind,
        size: 0.55,
        weight: 0.35 * (1 - k * 0.6),
      })
    }
  }
  // Tool arcs: out from the strand at the call, back in at the result.
  for (const s of steps) {
    if (s.kind !== 'tool_call' || spawnCallIds.has(s.id)) continue
    const result = pairs.get(s.id)
    if (!result) continue
    const strand = strandOf(s)
    const tc = norm(s.startMs)
    const tr = norm(result.startMs)
    const amp = strand.depth === 0 ? R * 0.95 : R * 0.42
    const end: ColorKey = result.tool?.isError ? 'error' : 'tool_result'
    const n = Math.round((strand.depth === 0 ? 46 : 26) * density)
    for (let i = 0; i <= n; i++) {
      const k = i / n
      const t = lerp(tc, tr, k)
      const p = strand.at(t)
      // Outward direction: away from the main axis.
      const dy = p[1]
      const dz = p[2]
      const len = Math.hypot(dy, dz) || 1
      const bulge = Math.sin(Math.PI * k) * amp
      particles.push({
        pos: [p[0], p[1] + (dy / len) * bulge, p[2] + (dz / len) * bulge],
        t,
        color: k < 0.5 ? 'tool_call' : end,
        size: 0.75,
        weight: 0.9,
      })
    }
  }

  return { nodes, particles, strands: [...strands.values()], length }
}

/**
 * Rotate + perspective-project a point for the 2D fallback. Mirrors the
 * scene's resting camera so the SVG and the canvas line up.
 */
export function projectPoint(
  p: Vec3,
  { tilt = 0.3, spin = 0.5, distance = 16, focal = 1 } = {},
): [number, number, number] {
  // spin around X
  const cy = Math.cos(spin)
  const sy = Math.sin(spin)
  const y1 = p[1] * cy - p[2] * sy
  const z1 = p[1] * sy + p[2] * cy
  // tilt around Z
  const ct = Math.cos(tilt)
  const st = Math.sin(tilt)
  const x2 = p[0] * ct - y1 * st
  const y2 = p[0] * st + y1 * ct
  const scale = (focal * distance) / (distance - z1)
  return [x2 * scale, y2 * scale, z1]
}
