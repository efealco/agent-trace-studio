import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useReducedMotion } from 'motion/react'
import { useTraceLibrary } from '@/core/traces/registry'
import { useUiStore } from '@/app/store'
import { cn } from '@/lib/cn'
import { buildHelixLayout } from './helixLayout'
import { HelixFallback } from './HelixFallback'
import { FALLBACK_PALETTE, readPalette } from './colors'
import { hasWebGL } from './webgl'

// three.js is requested as its own entry so it downloads in parallel with (and
// splits out of) the React Three Fiber scene chunk.
const HeroScene = lazy(() =>
  Promise.all([import('three'), import('./HeroScene')]).then(([, m]) => m),
)

const HERO_TRACE_ID = 'sample-multi-agent-orchestrator'

/** Silent boundary: any failure in the 3D chunk falls back to the static SVG. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    this.props.onError()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

/** `?hero=static` / `?hero=3d` force a mode (debugging, screenshots, tests). */
function forcedMode(): 'static' | '3d' | null {
  if (typeof window === 'undefined') return null
  const v = new URLSearchParams(window.location.search).get('hero')
  return v === 'static' || v === '3d' ? v : null
}

function whenIdle(cb: () => void): () => void {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number
    cancelIdleCallback?: (id: number) => void
  }
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(cb, { timeout: 900 })
    return () => w.cancelIdleCallback?.(id)
  }
  const id = window.setTimeout(cb, 200)
  return () => window.clearTimeout(id)
}

export type HeroVisualMode = 'static' | 'loading' | '3d'

/**
 * Hero visual: paints the static helix immediately (no layout shift, never
 * blocks LCP), then, when the browser is idle and WebGL + motion are allowed,
 * loads the three.js chunk and cross-fades to the live scene.
 */
export default function HeroVisual({ className }: { className?: string }) {
  const samples = useTraceLibrary((s) => s.samples)
  const trace = samples.find((t) => t.id === HERO_TRACE_ID) ?? samples[0]!
  const reduceMotion = useReducedMotion()
  const theme = useUiStore((s) => s.theme)
  const layout = useMemo(() => buildHelixLayout(trace), [trace])
  // Read after the theme class is applied (applyTheme runs before the store updates).
  const palette = useMemo(
    () => (typeof document === 'undefined' ? FALLBACK_PALETTE : readPalette()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme],
  )
  const [want3d, setWant3d] = useState(false)
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const [inView, setInView] = useState(true)
  const [pageVisible, setPageVisible] = useState(true)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const forced = forcedMode()
    if (forced === 'static' || reduceMotion) return
    return whenIdle(() => {
      if (forced === '3d' || hasWebGL()) setWant3d(true)
    })
  }, [reduceMotion])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), {
      rootMargin: '64px',
    })
    io.observe(el)
    const onVis = () => setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVis)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  const use3d = want3d && !failed && !reduceMotion
  const mode: HeroVisualMode = use3d ? (ready ? '3d' : 'loading') : 'static'

  return (
    <div
      ref={ref}
      className={cn('pointer-events-none absolute inset-0', className)}
      data-testid="hero-visual"
      data-mode={mode}
    >
      <div
        className={cn(
          'absolute inset-0 transition-opacity duration-1000',
          mode === '3d' ? 'opacity-0' : 'opacity-100',
        )}
      >
        <div className="absolute inset-x-[-10%] top-[4%] h-[46%] [@media(min-aspect-ratio:23/20)]:inset-y-0 [@media(min-aspect-ratio:23/20)]:top-0 [@media(min-aspect-ratio:23/20)]:right-[-4%] [@media(min-aspect-ratio:23/20)]:left-[36%] [@media(min-aspect-ratio:23/20)]:h-auto">
          <HelixFallback layout={layout} palette={palette} />
        </div>
      </div>
      {use3d && (
        <SceneBoundary onError={() => setFailed(true)}>
          <Suspense fallback={null}>
            <div
              className={cn(
                'absolute inset-0 transition-opacity duration-1000',
                ready ? 'opacity-100' : 'opacity-0',
              )}
            >
              <HeroScene
                layout={layout}
                palette={palette}
                light={theme === 'light'}
                active={inView && pageVisible}
                onReady={() => setReady(true)}
                onFail={() => setFailed(true)}
              />
            </div>
          </Suspense>
        </SceneBoundary>
      )}
    </div>
  )
}
