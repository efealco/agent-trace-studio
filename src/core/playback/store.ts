import { create } from 'zustand'
import type { Step, Trace } from '@/core/trace/schema'
import { PlaybackEngine, type PlaybackSnapshot, type Scheduler } from './engine'
import { visibleStepsAt } from './timeline'

/**
 * Zustand wrapper around a single PlaybackEngine.
 *
 * Views read playback state with selectors, e.g.
 *   const timeMs = usePlaybackStore((s) => s.timeMs)
 *   const steps  = useVisibleSteps()
 * and call actions via `usePlaybackStore.getState().play()` or
 * `usePlaybackStore((s) => s.play)`.
 */
export interface PlaybackState extends PlaybackSnapshot {
  trace: Trace | null
  /** Currently inspected step (drives the inspector, highlighted in every view). */
  selectedStepId: string | null
  /** Step under the pointer in any view, for cross-view hover linking. */
  hoveredStepId: string | null
  /** When true, selection follows the playback cursor. */
  followCursor: boolean

  loadTrace: (trace: Trace | null, options?: { atEnd?: boolean }) => void
  play: () => void
  pause: () => void
  toggle: () => void
  stepForward: () => void
  stepBack: () => void
  seek: (timeMs: number) => void
  seekToStep: (id: string) => void
  setSpeed: (speed: number) => void
  reset: () => void
  /** Select a step. By default this also seeks playback to it. */
  selectStep: (id: string | null, options?: { seek?: boolean }) => void
  hoverStep: (id: string | null) => void
  setFollowCursor: (follow: boolean) => void
}

export function createPlaybackStore(scheduler?: Scheduler) {
  const engine = new PlaybackEngine(scheduler)

  return create<PlaybackState>()((set, get) => {
    const sync = (snap: PlaybackSnapshot) => {
      const state = get()
      let selectedStepId = state.selectedStepId
      if (state.followCursor && snap.timeline) {
        selectedStepId = snap.cursor >= 0 ? (snap.timeline.steps[snap.cursor]?.id ?? null) : null
      }
      set({ ...snap, selectedStepId })
    }
    engine.subscribe(sync)

    return {
      ...engine.getSnapshot(),
      trace: null,
      selectedStepId: null,
      hoveredStepId: null,
      followCursor: true,

      loadTrace: (trace, options) => {
        set({ trace, selectedStepId: null, hoveredStepId: null, followCursor: true })
        engine.load(trace, options)
      },
      play: () => {
        set({ followCursor: true })
        engine.play()
      },
      pause: () => engine.pause(),
      toggle: () => {
        if (!get().playing) set({ followCursor: true })
        engine.toggle()
      },
      stepForward: () => {
        set({ followCursor: true })
        engine.stepForward()
      },
      stepBack: () => {
        set({ followCursor: true })
        engine.stepBack()
      },
      seek: (t) => {
        set({ followCursor: true })
        engine.seek(t)
      },
      seekToStep: (id) => engine.seekToStep(id),
      setSpeed: (speed) => engine.setSpeed(speed),
      reset: () => {
        set({ followCursor: true })
        engine.reset()
      },
      selectStep: (id, options) => {
        if (id === null) return set({ selectedStepId: null })
        const seek = options?.seek ?? true
        set({ selectedStepId: id, followCursor: false })
        if (seek) {
          engine.pause()
          engine.seekToStep(id)
          // seekToStep may land on an earlier step sharing the start time; keep the user's pick.
          set({ selectedStepId: id })
        }
      },
      hoverStep: (id) => set({ hoveredStepId: id }),
      setFollowCursor: (follow) => {
        set({ followCursor: follow })
        if (follow) sync(engine.getSnapshot())
      },
    }
  })
}

/** The app-wide playback store. */
export const usePlaybackStore = createPlaybackStore()

/* ------------------------------------------------------------------ hooks */

/** Steps visible at the current playback time (stable while the cursor doesn't move). */
export function useVisibleSteps(): readonly Step[] {
  const timeline = usePlaybackStore((s) => s.timeline)
  const cursor = usePlaybackStore((s) => s.cursor)
  return useMemoSteps(timeline, cursor)
}

const memo = new WeakMap<object, Map<number, readonly Step[]>>()
function useMemoSteps(timeline: PlaybackSnapshot['timeline'], cursor: number): readonly Step[] {
  if (!timeline) return EMPTY
  let byCursor = memo.get(timeline)
  if (!byCursor) {
    byCursor = new Map()
    memo.set(timeline, byCursor)
  }
  let steps = byCursor.get(cursor)
  if (!steps) {
    steps = cursor < 0 ? EMPTY : visibleStepsAt(timeline, timeline.starts[cursor]!)
    byCursor.set(cursor, steps)
  }
  return steps
}
const EMPTY: readonly Step[] = Object.freeze([])

/** The currently selected step object, if any. */
export function useSelectedStep(): Step | null {
  return usePlaybackStore((s) => {
    if (!s.selectedStepId || !s.timeline) return null
    const i = s.timeline.indexById.get(s.selectedStepId)
    return i === undefined ? null : (s.timeline.steps[i] ?? null)
  })
}
