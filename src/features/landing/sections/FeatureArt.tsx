import { motion, type Transition } from 'motion/react'
import type { ReactNode } from 'react'
import { useLoop } from './useLoop'

/**
 * Small looping SVG illustrations for the feature grid. Each one is a
 * miniature of the real view, drawn with the step-kind palette. They pause
 * off-screen and render a still frame under prefers-reduced-motion.
 */

const K = {
  user: 'var(--kind-user)',
  assistant: 'var(--kind-assistant)',
  thinking: 'var(--kind-thinking)',
  tool_call: 'var(--kind-tool_call)',
  tool_result: 'var(--kind-tool_result)',
  error: 'var(--kind-error)',
  subagent: 'var(--kind-subagent)',
  line: 'var(--line-strong)',
  faint: 'var(--line)',
  accent: 'var(--accent)',
  muted: 'var(--subtle)',
}

const DUR = 4.2

function loop(duration = DUR, extra: Partial<Transition> = {}): Transition {
  return { duration, repeat: Infinity, ease: 'linear', ...extra }
}

/** Keyframe timing for "off until p, on until the loop resets". */
function onAt(p: number, off: number, on = 1) {
  const a = Math.min(0.9, Math.max(0.001, p))
  return {
    values: [off, off, on, on, off],
    times: [0, a, Math.min(0.92, a + 0.04), 0.93, 1],
  }
}

function Art({ children, label }: { children: (live: boolean) => ReactNode; label: string }) {
  const [ref, live] = useLoop<SVGSVGElement>()
  return (
    <svg ref={ref} viewBox="0 0 240 120" className="h-full w-full" aria-hidden data-art={label}>
      {children(live)}
    </svg>
  )
}

/* ------------------------------------------------------------------ Replay */
export function ReplayArt() {
  const kinds = [
    'user',
    'thinking',
    'tool_call',
    'tool_result',
    'thinking',
    'tool_call',
    'assistant',
  ] as const
  const heights = [22, 30, 16, 26, 34, 18, 40]
  return (
    <Art label="replay">
      {(live) => (
        <>
          {kinds.map((k, i) => {
            const x = 26 + i * 28
            const p = (x + 9 - 18) / 204
            const t = onAt(p, 0.16)
            return (
              <motion.rect
                key={i}
                x={x}
                y={82 - heights[i]!}
                width={18}
                height={heights[i]}
                rx={4}
                style={{ fill: K[k] }}
                initial={false}
                animate={{ opacity: live ? t.values : p < 0.72 ? 1 : 0.16 }}
                transition={live ? loop(DUR, { times: t.times }) : { duration: 0 }}
              />
            )
          })}
          <rect x={18} y={96} width={204} height={4} rx={2} style={{ fill: K.faint }} />
          <motion.rect
            x={18}
            y={96}
            height={4}
            rx={2}
            style={{ fill: K.accent }}
            initial={false}
            animate={{ width: live ? [0, 204, 204] : 147 }}
            transition={live ? loop(DUR, { times: [0, 0.93, 1] }) : { duration: 0 }}
          />
          <motion.g
            initial={false}
            animate={{ x: live ? [0, 204, 204] : 147 }}
            transition={live ? loop(DUR, { times: [0, 0.93, 1] }) : { duration: 0 }}
          >
            <line
              x1={18}
              x2={18}
              y1={30}
              y2={98}
              style={{ stroke: K.accent }}
              strokeWidth={1}
              strokeDasharray="2 3"
            />
            <circle cx={18} cy={98} r={5} style={{ fill: 'var(--fg)' }} />
          </motion.g>
        </>
      )}
    </Art>
  )
}

/* ------------------------------------------------------------------- Graph */
export function GraphArt() {
  const nodes = [
    { x: 30, y: 60, c: K.user, p: 0 },
    { x: 82, y: 60, c: K.thinking, p: 0.18 },
    { x: 148, y: 22, c: K.subagent, p: 0.45 },
    { x: 148, y: 60, c: K.subagent, p: 0.45 },
    { x: 148, y: 98, c: K.subagent, p: 0.45 },
    { x: 210, y: 60, c: K.assistant, p: 0.75 },
  ]
  const edges = [
    { d: 'M30 60 L82 60', from: 0, to: 0.18 },
    { d: 'M82 60 C112 60 116 22 148 22', from: 0.2, to: 0.45 },
    { d: 'M82 60 L148 60', from: 0.2, to: 0.45 },
    { d: 'M82 60 C112 60 116 98 148 98', from: 0.2, to: 0.45 },
    { d: 'M148 22 C180 22 182 60 210 60', from: 0.5, to: 0.75 },
    { d: 'M148 60 L210 60', from: 0.5, to: 0.75 },
    { d: 'M148 98 C180 98 182 60 210 60', from: 0.5, to: 0.75 },
  ]
  return (
    <Art label="graph">
      {(live) => (
        <>
          {edges.map((e, i) => (
            <path key={i} d={e.d} fill="none" style={{ stroke: K.line }} strokeWidth={1.5} />
          ))}
          {edges.map((e, i) => (
            <motion.path
              key={`g${i}`}
              d={e.d}
              fill="none"
              style={{ stroke: K.accent }}
              strokeWidth={2}
              strokeLinecap="round"
              initial={false}
              animate={{
                pathLength: live ? [0, 0, 1, 1, 0] : 1,
                opacity: live ? [1, 1, 1, 1, 0] : 0.9,
              }}
              transition={
                live
                  ? loop(DUR, { times: [0, e.from, e.to, 0.93, 1], ease: 'easeInOut' })
                  : { duration: 0 }
              }
            />
          ))}
          {nodes.map((n, i) => {
            const t = onAt(n.p, 0.35)
            return (
              <g key={i}>
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={11}
                  style={{ fill: 'var(--bg-elevated)', stroke: K.line }}
                />
                <motion.circle
                  cx={n.x}
                  cy={n.y}
                  r={6}
                  style={{ fill: n.c }}
                  initial={false}
                  animate={{ opacity: live ? t.values : 1 }}
                  transition={live ? loop(DUR, { times: t.times }) : { duration: 0 }}
                />
              </g>
            )
          })}
        </>
      )}
    </Art>
  )
}

/* ---------------------------------------------------------------- Timeline */
export function TimelineArt() {
  const lanes = [
    {
      c: K.assistant,
      bars: [
        [0, 34],
        [150, 44],
      ],
    },
    { c: K.subagent, bars: [[40, 70]] },
    {
      c: K.tool_call,
      bars: [
        [46, 22],
        [86, 38],
      ],
    },
    { c: K.tool_result, bars: [[52, 96]] },
  ] as const
  const x0 = 34
  const w = 194
  return (
    <Art label="timeline">
      {(live) => (
        <>
          {lanes.map((lane, li) => (
            <g key={li}>
              <circle cx={16} cy={24 + li * 24} r={3.5} style={{ fill: lane.c }} />
              <line
                x1={x0}
                x2={x0 + w}
                y1={24 + li * 24}
                y2={24 + li * 24}
                style={{ stroke: K.faint }}
              />
              {lane.bars.map(([s, len], bi) => {
                const p = s / w
                const end = (s + len) / w
                return (
                  <motion.rect
                    key={bi}
                    x={x0 + s}
                    y={17 + li * 24}
                    height={14}
                    rx={4}
                    style={{ fill: lane.c }}
                    fillOpacity={0.85}
                    initial={false}
                    animate={{ width: live ? [0, 0, len, len, 0] : len }}
                    transition={
                      live
                        ? loop(DUR, { times: [0, p * 0.9, Math.min(0.92, end * 0.9), 0.93, 1] })
                        : { duration: 0 }
                    }
                  />
                )
              })}
            </g>
          ))}
          <motion.line
            y1={8}
            y2={112}
            style={{ stroke: 'var(--fg)' }}
            strokeOpacity={0.5}
            strokeWidth={1}
            initial={false}
            animate={{
              x1: live ? [x0, x0 + w * 0.9 + 20, x0 + w] : x0 + w,
              x2: live ? [x0, x0 + w * 0.9 + 20, x0 + w] : x0 + w,
            }}
            transition={live ? loop(DUR, { times: [0, 0.9, 1] }) : { duration: 0 }}
          />
        </>
      )}
    </Art>
  )
}

/* --------------------------------------------------------------- Analytics */
export function AnalyticsArt() {
  const a = [40, 62, 30, 74, 52, 36]
  const b = [56, 44, 48, 60, 70, 42]
  const C = 2 * Math.PI * 26
  return (
    <Art label="analytics">
      {(live) => (
        <>
          {a.map((h, i) => {
            const x = 18 + i * 22
            const cached = live ? [h * 0.55, b[i]! * 0.55, h * 0.55] : h * 0.55
            const total = live ? [h, b[i]!, h] : h
            const tr = live
              ? { duration: 5, repeat: Infinity, ease: 'easeInOut' as const, delay: i * 0.08 }
              : { duration: 0 }
            return (
              <g key={i}>
                <motion.rect
                  x={x}
                  width={14}
                  rx={3}
                  style={{ fill: K.accent }}
                  fillOpacity={0.85}
                  initial={false}
                  animate={{ height: total, y: live ? [100 - h, 100 - b[i]!, 100 - h] : 100 - h }}
                  transition={tr}
                />
                <motion.rect
                  x={x}
                  width={14}
                  rx={3}
                  style={{ fill: K.tool_result }}
                  initial={false}
                  animate={{
                    height: cached,
                    y: live ? [100 - h * 0.55, 100 - b[i]! * 0.55, 100 - h * 0.55] : 100 - h * 0.55,
                  }}
                  transition={tr}
                />
              </g>
            )
          })}
          <line x1={14} x2={152} y1={100.5} y2={100.5} style={{ stroke: K.line }} />
          <g transform="translate(196 60) rotate(-90)">
            <circle r={26} fill="none" style={{ stroke: K.faint }} strokeWidth={10} />
            <motion.circle
              r={26}
              fill="none"
              style={{ stroke: K.tool_result }}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={C}
              initial={false}
              animate={{
                strokeDashoffset: live ? [C * 0.95, C * 0.38, C * 0.38, C * 0.95] : C * 0.38,
              }}
              transition={
                live ? loop(5, { times: [0, 0.45, 0.85, 1], ease: 'easeInOut' }) : { duration: 0 }
              }
            />
            <motion.circle
              r={26}
              fill="none"
              style={{ stroke: K.thinking }}
              strokeWidth={10}
              strokeDasharray={`${C * 0.16} ${C}`}
              initial={false}
              animate={{ rotate: live ? [0, 223, 223, 0] : 223 }}
              transition={
                live ? loop(5, { times: [0, 0.45, 0.85, 1], ease: 'easeInOut' }) : { duration: 0 }
              }
            />
          </g>
        </>
      )}
    </Art>
  )
}

/* ----------------------------------------------------------------- Compare */
export function CompareArt() {
  const rowA = [
    [K.user, 22],
    [K.thinking, 30],
    [K.tool_call, 18],
    [K.tool_result, 26],
    [K.assistant, 46],
  ] as const
  const rowB = [
    [K.user, 22],
    [K.thinking, 30],
    [K.tool_call, 18],
    [K.error, 20],
    [K.tool_call, 18],
    [K.tool_result, 26],
    [K.assistant, 46],
  ] as const
  const row = (
    items: readonly (readonly [string, number])[],
    y: number,
    diffIdx: number,
    live: boolean,
  ) => {
    let x = 16
    return items.map(([c, w], i) => {
      const el = (
        <motion.rect
          key={i}
          x={x}
          y={y}
          width={w}
          height={18}
          rx={4}
          style={{ fill: c }}
          fillOpacity={i >= diffIdx ? 0.95 : 0.4}
          initial={false}
          animate={i === diffIdx && live ? { opacity: [1, 0.35, 1] } : { opacity: 1 }}
          transition={
            i === diffIdx && live
              ? { duration: 1.6, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0 }
          }
        />
      )
      x += w + 4
      return el
    })
  }
  return (
    <Art label="compare">
      {(live) => (
        <>
          <text x={16} y={22} className="fill-subtle font-mono" fontSize={9}>
            run A
          </text>
          {row(rowA, 28, 3, live)}
          <text x={16} y={70} className="fill-subtle font-mono" fontSize={9}>
            run B
          </text>
          {row(rowB, 76, 3, live)}
          <path d="M120 50 L120 72" style={{ stroke: K.error }} strokeDasharray="2 3" />
          <motion.rect
            x={118}
            y={22}
            width={0}
            height={78}
            initial={false}
            style={{ fill: K.accent }}
            fillOpacity={0.12}
            animate={{ x: live ? [16, 116, 116, 16] : 116, width: live ? [2, 2, 120, 2] : 2 }}
            transition={
              live ? loop(DUR, { times: [0, 0.4, 0.8, 1], ease: 'easeInOut' }) : { duration: 0 }
            }
          />
        </>
      )}
    </Art>
  )
}

/* -------------------------------------------------------------------- Live */
export function LiveArt() {
  const rows = [
    [K.user, 120],
    [K.thinking, 150],
    [K.tool_call, 90],
    [K.tool_result, 136],
    [K.assistant, 160],
  ] as const
  return (
    <Art label="live">
      {(live) => (
        <>
          <rect
            x={10}
            y={6}
            width={220}
            height={108}
            rx={10}
            style={{ fill: 'var(--bg-elevated)', stroke: K.line }}
          />
          <circle cx={22} cy={18} r={2.5} style={{ fill: K.line }} />
          <circle cx={31} cy={18} r={2.5} style={{ fill: K.line }} />
          <circle cx={40} cy={18} r={2.5} style={{ fill: K.line }} />
          <rect x={150} y={11} width={70} height={14} rx={7} style={{ fill: K.faint }} />
          <text x={158} y={21} className="fill-subtle font-mono" fontSize={8}>
            sk-ant-••••
          </text>
          {rows.map(([c, w], i) => {
            const p = 0.08 + i * 0.15
            const t = onAt(p, 0)
            return (
              <motion.g
                key={i}
                initial={false}
                animate={live ? { opacity: t.values, y: [6, 6, 0, 0, 0] } : { opacity: 1, y: 0 }}
                transition={live ? loop(DUR, { times: t.times, ease: 'easeOut' }) : { duration: 0 }}
              >
                <rect x={22} y={34 + i * 15} width={8} height={8} rx={2} style={{ fill: c }} />
                <rect
                  x={36}
                  y={36 + i * 15}
                  width={w * 0.9}
                  height={4}
                  rx={2}
                  style={{ fill: K.line }}
                />
              </motion.g>
            )
          })}
          <motion.rect
            x={22}
            width={6}
            height={9}
            style={{ fill: K.accent }}
            initial={false}
            animate={
              live
                ? {
                    y: [34, 34, 49, 64, 79, 94, 109, 34].map((v) => Math.min(v, 100)),
                    opacity: [1, 0, 1, 0, 1, 0, 1, 1],
                  }
                : { y: 100, opacity: 1 }
            }
            transition={live ? loop(DUR, { ease: 'linear' }) : { duration: 0 }}
          />
        </>
      )}
    </Art>
  )
}

/* ------------------------------------------------------------------- Share */
export function ShareArt() {
  const text = '/studio?trace=multi-agent'
  return (
    <Art label="share">
      {(live) => (
        <>
          <rect
            x={14}
            y={34}
            width={212}
            height={30}
            rx={15}
            style={{ fill: 'var(--bg-elevated)', stroke: K.line }}
          />
          <g
            transform="translate(28 42)"
            style={{ stroke: K.accent }}
            fill="none"
            strokeWidth={1.8}
            strokeLinecap="round"
          >
            <path d="M6 9 L10 5" />
            <path d="M5 6.5 L3.5 8 a2.8 2.8 0 0 0 4 4 L9 10.5" />
            <path d="M11 7.5 L12.5 6 a2.8 2.8 0 0 0 -4 -4 L7 3.5" />
          </g>
          <clipPath id="share-clip">
            <motion.rect
              x={48}
              y={38}
              height={22}
              initial={false}
              animate={{ width: live ? [0, 0, 160, 160, 0] : 160 }}
              transition={
                live
                  ? loop(DUR, { times: [0, 0.08, 0.5, 0.94, 1], ease: 'linear' })
                  : { duration: 0 }
              }
            />
          </clipPath>
          <text
            x={48}
            y={53}
            clipPath="url(#share-clip)"
            className="fill-fg font-mono"
            fontSize={10}
          >
            {text}
          </text>
          <motion.g
            initial={false}
            animate={live ? { opacity: [0, 0, 1, 1, 0], y: [6, 6, 0, 0, 0] } : { opacity: 1, y: 0 }}
            transition={live ? loop(DUR, { times: [0, 0.55, 0.62, 0.92, 1] }) : { duration: 0 }}
          >
            <rect
              x={84}
              y={78}
              width={72}
              height={22}
              rx={11}
              style={{ fill: K.tool_result }}
              fillOpacity={0.15}
            />
            <path
              d="M96 89 l3 3 l6 -6"
              fill="none"
              style={{ stroke: K.tool_result }}
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            <text x={110} y={93} style={{ fill: K.tool_result }} fontSize={10} fontWeight={500}>
              Copied
            </text>
          </motion.g>
        </>
      )}
    </Art>
  )
}

/* ------------------------------------------------------------------ Import */
export function ImportArt() {
  const lines = [
    ['"text"', K.user],
    ['"thinking"', K.thinking],
    ['"tool_use"', K.tool_call],
    ['"tool_result"', K.tool_result],
    ['"usage"', K.muted],
  ] as const
  return (
    <Art label="import">
      {(live) => (
        <>
          <text x={12} y={18} className="fill-subtle font-mono" fontSize={9}>
            {'{ "content": ['}
          </text>
          {lines.map(([label], i) => (
            <text key={i} x={20} y={33 + i * 15} className="fill-muted font-mono" fontSize={9}>
              {label}
            </text>
          ))}
          <text x={12} y={112} className="fill-subtle font-mono" fontSize={9}>
            {']}'}
          </text>
          <line
            x1={102}
            x2={136}
            y1={60}
            y2={60}
            style={{ stroke: K.line }}
            strokeDasharray="2 3"
          />
          <motion.circle
            cy={60}
            r={3}
            style={{ fill: K.accent }}
            initial={false}
            animate={{ cx: live ? [102, 136] : 136, opacity: live ? [0, 1, 0] : 0 }}
            transition={live ? loop(1.2, { ease: 'easeInOut' }) : { duration: 0 }}
          />
          {lines.slice(0, 4).map(([, c], i) => {
            const t = onAt(0.1 + i * 0.17, 0.12)
            return (
              <motion.g
                key={i}
                initial={false}
                animate={{ opacity: live ? t.values : 1 }}
                transition={live ? loop(DUR, { times: t.times }) : { duration: 0 }}
              >
                <rect
                  x={146}
                  y={22 + i * 21}
                  width={82}
                  height={16}
                  rx={4}
                  style={{ fill: c }}
                  fillOpacity={0.14}
                />
                <rect x={151} y={27 + i * 21} width={6} height={6} rx={1.5} style={{ fill: c }} />
                <rect
                  x={162}
                  y={28.5 + i * 21}
                  width={40 + ((i * 17) % 22)}
                  height={3}
                  rx={1.5}
                  style={{ fill: c }}
                  fillOpacity={0.7}
                />
              </motion.g>
            )
          })}
        </>
      )}
    </Art>
  )
}
