import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, type RootState } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DynamicDrawUsage,
  type Group,
  IcosahedronGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
} from 'three'
import type { HelixLayout } from './helixLayout'
import type { Palette } from './colors'

/**
 * The hero's real-time scene: a sample trace as a luminous helix. Lazy-loaded
 * (three.js lives in this chunk only). One draw call for all particles, one
 * for node halos, one instanced mesh for node cores, one for the pulse heads.
 */

export interface HeroSceneProps {
  layout: HelixLayout
  palette: Palette
  /** False while off-screen or the tab is hidden: rendering stops entirely. */
  active: boolean
  light: boolean
  onReady: () => void
  onFail: () => void
}

/** Replay loop timing (seconds). */
const RUN = 11
const HOLD = 1.8
const FADE = 1
const LOOP = RUN + HOLD + FADE
const TILT = 0.3
const SPIN = 0.5

const VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aT;
  attribute float aSize;
  attribute float aWeight;
  uniform float uT;
  uniform float uFade;
  uniform float uPx;
  uniform float uClock;
  uniform float uTrail;
  uniform float uDim;
  uniform float uFlash;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float lit;
    float boost = 0.0;
    if (aT < 0.0) {
      lit = 0.22 + 0.18 * sin(uClock * 0.7 + aSize * 91.0);
    } else {
      float dt = uT - aT;
      float past = step(0.0, dt) * uFade;
      float trail = exp(-max(dt, 0.0) / uTrail);
      boost = trail * past;
      lit = mix(uDim, 0.5 + uFlash * trail, past);
    }
    vAlpha = lit * aWeight;
    vColor = aColor;
    gl_PointSize = aSize * (1.0 + 0.9 * boost) * uPx * (40.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`

const FRAG = /* glsl */ `
  uniform float uSharp;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(smoothstep(0.5, 0.0, d), uSharp) * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor * a, a);
  }
`

function makeMaterial(opts: { trail: number; dim: number; flash: number; sharp: number }) {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    uniforms: {
      uT: { value: 0 },
      uFade: { value: 1 },
      uPx: { value: 1 },
      uClock: { value: 0 },
      uTrail: { value: opts.trail },
      uDim: { value: opts.dim },
      uFlash: { value: opts.flash },
      uSharp: { value: opts.sharp },
    },
  })
}

function setBlending(m: ShaderMaterial, light: boolean) {
  m.blendDst = light ? OneMinusSrcAlphaFactor : OneFactor
  m.needsUpdate = true
}

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

interface FrameRuntime {
  clock: number
  pointer: { x: number; y: number }
  dummy: Object3D
  tint: Color
}

interface FrameTargets {
  layout: HelixLayout
  palette: Palette
  materials: Record<'particles' | 'halos' | 'heads', ShaderMaterial>
  cores: InstancedMesh
  heads: BufferGeometry
  outer: Group | null
  inner: Group | null
}

/** Per-frame update, kept outside the component: it mutates three.js objects in place. */
function updateFrame(rt: FrameRuntime, state: RootState, delta: number, x: FrameTargets) {
  const { layout, palette, materials, cores, heads, outer: o, inner: inn } = x
  const dt = Math.min(delta, 1 / 20)
  rt.clock += dt
  const loopT = rt.clock % LOOP
  const t = Math.min(1, loopT / RUN)
  const fade = loopT < RUN + HOLD ? 1 : 1 - (loopT - RUN - HOLD) / FADE
  const px = state.gl.getPixelRatio() * (state.size.height / 900)

  for (const m of Object.values(materials)) {
    m.uniforms.uT!.value = t
    m.uniforms.uFade!.value = fade
    m.uniforms.uPx!.value = px
    m.uniforms.uClock!.value = rt.clock
  }

  // Node cores: grow + brighten as the pulse reaches them.
  layout.nodes.forEach((node, i) => {
    const age = t - node.t
    const lit = age >= 0 ? fade : 0
    const flash = age >= 0 ? Math.exp(-age / 0.02) * fade : 0
    rt.dummy.position.set(...node.pos)
    rt.dummy.scale.setScalar(node.size * (0.45 + 0.4 * lit + 0.55 * flash))
    rt.dummy.updateMatrix()
    cores.setMatrixAt(i, rt.dummy.matrix)
    const [r, g, b] = palette[node.kind]
    const k = 0.28 + 0.72 * lit
    const w = flash * 0.6
    rt.tint.setRGB(r * k + w, g * k + w, b * k + w)
    cores.setColorAt(i, rt.tint)
  })
  cores.instanceMatrix.needsUpdate = true
  if (cores.instanceColor) cores.instanceColor.needsUpdate = true

  // Pulse heads ride each active strand.
  const hp = heads.getAttribute('position') as BufferAttribute
  const hw = heads.getAttribute('aWeight') as BufferAttribute
  layout.strands.forEach((s, i) => {
    const on = t >= s.t0 && t <= s.t1 && t < 1 ? fade : 0
    const p = s.at(t)
    hp.setXYZ(i, p[0], p[1], p[2])
    hw.setX(i, on * (s.depth === 0 ? 0.95 : 0.7))
  })
  hp.needsUpdate = true
  hw.needsUpdate = true

  // Responsive placement: helix to the right of the copy on wide screens,
  // centered behind it on narrow ones.
  if (!o || !inn) return
  const { width, height } = state.viewport
  const wide = width / height > 1.15
  const scale = wide
    ? Math.min((width * 0.56) / layout.length, 0.8)
    : Math.min(width * 1.15, height * 0.72) / layout.length
  const scroll = Math.min(1.5, window.scrollY / Math.max(1, window.innerHeight))
  o.scale.setScalar(scale)
  o.position.x = wide ? width * 0.17 : 0
  o.position.y = (wide ? -height * 0.02 : height * 0.25) + scroll * height * 0.25
  o.rotation.z = wide ? TILT : TILT + 0.12
  inn.rotation.x = SPIN + rt.clock * 0.12 + scroll * 0.8
  // Gentle pointer parallax.
  const cam = state.camera
  cam.position.x += (rt.pointer.x * 0.9 - cam.position.x) * 0.04
  cam.position.y += (-rt.pointer.y * 0.6 - cam.position.y) * 0.04
  cam.lookAt(0, 0, 0)
}

function Helix({ layout, palette, light }: Pick<HeroSceneProps, 'layout' | 'palette' | 'light'>) {
  const outer = useRef<Group>(null)
  const inner = useRef<Group>(null)

  // ---- static particle cloud (strands, arcs, rungs, dust) ----
  const particles = useMemo(() => {
    const dust = 700
    const n = layout.particles.length + dust
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const t = new Float32Array(n)
    const size = new Float32Array(n)
    const weight = new Float32Array(n)
    layout.particles.forEach((p, i) => {
      pos.set(p.pos, i * 3)
      col.set(palette[p.color], i * 3)
      t[i] = p.t
      size[i] = p.size * 2.4
      weight[i] = p.weight
    })
    const rand = seeded(7)
    for (let j = 0; j < dust; j++) {
      const i = layout.particles.length + j
      const x = (rand() - 0.5) * layout.length * 1.6
      const r = 2.2 + rand() * 6
      const a = rand() * Math.PI * 2
      pos.set([x, Math.cos(a) * r, Math.sin(a) * r], i * 3)
      col.set(rand() > 0.5 ? palette.strand : palette.subagent, i * 3)
      t[i] = -1
      size[i] = 0.6 + rand() * 1.4
      weight[i] = 0.35 + rand() * 0.5
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('aColor', new BufferAttribute(col, 3))
    g.setAttribute('aT', new BufferAttribute(t, 1))
    g.setAttribute('aSize', new BufferAttribute(size, 1))
    g.setAttribute('aWeight', new BufferAttribute(weight, 1))
    return g
  }, [layout, palette])

  // ---- node halos (points) + cores (instanced spheres) ----
  const halos = useMemo(() => {
    const n = layout.nodes.length
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    const t = new Float32Array(n)
    const size = new Float32Array(n)
    const weight = new Float32Array(n)
    layout.nodes.forEach((node, i) => {
      pos.set(node.pos, i * 3)
      col.set(palette[node.kind], i * 3)
      t[i] = node.t
      size[i] = node.size * 95
      weight[i] = 0.55
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setAttribute('aColor', new BufferAttribute(col, 3))
    g.setAttribute('aT', new BufferAttribute(t, 1))
    g.setAttribute('aSize', new BufferAttribute(size, 1))
    g.setAttribute('aWeight', new BufferAttribute(weight, 1))
    return g
  }, [layout, palette])

  const cores = useMemo(() => {
    const mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 2),
      new MeshBasicMaterial({ toneMapped: false }),
      layout.nodes.length,
    )
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    const c = new Color()
    layout.nodes.forEach((node, i) => mesh.setColorAt(i, c.setRGB(...palette[node.kind])))
    return mesh
  }, [layout, palette])

  // ---- pulse heads, one per strand ----
  const heads = useMemo(() => {
    const n = layout.strands.length
    const g = new BufferGeometry()
    const pos = new Float32Array(n * 3)
    const col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set(light ? palette.strand : [1, 1, 1], i * 3)
    g.setAttribute('position', new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage))
    g.setAttribute('aColor', new BufferAttribute(col, 3))
    g.setAttribute('aT', new BufferAttribute(new Float32Array(n).fill(-2), 1))
    g.setAttribute('aSize', new BufferAttribute(new Float32Array(n).fill(26), 1))
    g.setAttribute(
      'aWeight',
      new BufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage),
    )
    return g
  }, [layout, palette, light])

  const materials = useMemo(
    () => ({
      particles: makeMaterial({ trail: 0.035, dim: 0.2, flash: 1.6, sharp: 1.6 }),
      halos: makeMaterial({ trail: 0.02, dim: 0.0, flash: 2.2, sharp: 2.4 }),
      heads: makeMaterial({ trail: 1, dim: 1, flash: 0, sharp: 2 }),
    }),
    [],
  )

  useEffect(() => {
    setBlending(materials.particles, light)
    setBlending(materials.halos, light)
    setBlending(materials.heads, light)
  }, [light, materials])

  useEffect(
    () => () => {
      particles.dispose()
      halos.dispose()
      heads.dispose()
    },
    [particles, halos, heads],
  )
  useEffect(
    () => () => {
      cores.geometry.dispose()
      ;(cores.material as MeshBasicMaterial).dispose()
      cores.dispose()
    },
    [cores],
  )
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials])

  const runtime = useRef<FrameRuntime>({
    clock: 0,
    pointer: { x: 0, y: 0 },
    dummy: new Object3D(),
    tint: new Color(),
  })

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      runtime.current.pointer.x = (e.clientX / window.innerWidth) * 2 - 1
      runtime.current.pointer.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  useFrame((state, delta) =>
    updateFrame(runtime.current, state, delta, {
      layout,
      palette,
      materials,
      cores,
      heads,
      outer: outer.current,
      inner: inner.current,
    }),
  )

  return (
    <group ref={outer}>
      <group ref={inner}>
        <points geometry={particles} material={materials.particles} frustumCulled={false} />
        <points geometry={halos} material={materials.halos} frustumCulled={false} />
        <primitive object={cores} />
        <points geometry={heads} material={materials.heads} frustumCulled={false} />
      </group>
    </group>
  )
}

export default function HeroScene({
  layout,
  palette,
  active,
  light,
  onReady,
  onFail,
}: HeroSceneProps) {
  const maxDpr = Math.min(1.5, typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1)
  const [dpr, setDpr] = useState(maxDpr)

  return (
    <Canvas
      dpr={dpr}
      frameloop={active ? 'always' : 'never'}
      camera={{ position: [0, 0, 16], fov: 35, near: 0.1, far: 100 }}
      gl={{ antialias: false, alpha: true, powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault()
          onFail()
        })
        requestAnimationFrame(() => requestAnimationFrame(onReady))
      }}
      aria-hidden
    >
      <PerformanceMonitor
        onDecline={() => setDpr(1)}
        onIncline={() => setDpr(maxDpr)}
        flipflops={3}
        onFallback={() => setDpr(1)}
      />
      <Helix layout={layout} palette={palette} light={light} />
    </Canvas>
  )
}
