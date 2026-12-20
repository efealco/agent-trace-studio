import { memo, useMemo } from 'react'
import { cn } from '@/lib/cn'
import type { HelixLayout } from './helixLayout'
import { projectPoint } from './helixLayout'
import { FALLBACK_PALETTE, toCss, type Palette } from './colors'

/**
 * Static SVG rendering of the hero helix: shown while the 3D chunk loads, when
 * WebGL is unavailable and when the user prefers reduced motion. It projects
 * the same layout the WebGL scene uses, in its fully played-out state.
 */
export const HelixFallback = memo(function HelixFallback({
  layout,
  palette = FALLBACK_PALETTE,
  className,
}: {
  layout: HelixLayout
  palette?: Palette
  className?: string
}) {
  const { dots, nodes } = useMemo(() => {
    const dots = layout.particles
      .filter((_, i) => i % 2 === 0)
      .map((p) => {
        const [x, y, z] = projectPoint(p.pos)
        return { x, y: -y, z, r: 0.03 * p.size, c: p.color, o: 0.25 + 0.55 * p.weight }
      })
      .sort((a, b) => a.z - b.z)
    const nodes = layout.nodes
      .map((n) => {
        const [x, y, z] = projectPoint(n.pos)
        return { id: n.id, x, y: -y, z, r: n.size * 0.55, c: n.kind }
      })
      .sort((a, b) => a.z - b.z)
    return { dots, nodes }
  }, [layout])

  const half = layout.length / 2 + 1
  return (
    <svg
      viewBox={`${-half} ${-half * 0.62} ${half * 2} ${half * 1.24}`}
      preserveAspectRatio="xMidYMid meet"
      className={cn('h-full w-full', className)}
      role="img"
      aria-label="A sample agent run drawn as a glowing helix: each step is a colored node, tool calls arc out and back, and three subagents spiral alongside the main run."
    >
      <defs>
        <filter id="helix-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="0.12" />
        </filter>
      </defs>
      <g>
        {dots.map((d, i) => (
          <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={toCss(palette[d.c])} fillOpacity={d.o} />
        ))}
      </g>
      <g filter="url(#helix-glow)">
        {nodes.map((n) => (
          <circle key={n.id} cx={n.x} cy={n.y} r={n.r * 1.9} fill={toCss(palette[n.c], 0.55)} />
        ))}
      </g>
      <g>
        {nodes.map((n) => (
          <circle key={n.id} cx={n.x} cy={n.y} r={n.r * 0.7} fill={toCss(palette[n.c])} />
        ))}
      </g>
    </svg>
  )
})
