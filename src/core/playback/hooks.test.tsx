import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getSampleTraces } from '@/core/traces/samples'
import { nextSpeed } from './engine'
import { usePlaybackStore, useSelectedStep, useVisibleSteps } from './store'

describe('playback hooks', () => {
  it('exposes visible steps and the selected step', () => {
    const trace = getSampleTraces()[0]!
    act(() => usePlaybackStore.getState().loadTrace(trace))
    const visible = renderHook(() => useVisibleSteps())
    const selected = renderHook(() => useSelectedStep())
    expect(visible.result.current).toHaveLength(1)
    expect(selected.result.current?.kind).toBe('user')

    const first = visible.result.current
    visible.rerender()
    expect(visible.result.current).toBe(first) // memoized per cursor

    act(() => usePlaybackStore.getState().stepForward())
    expect(visible.result.current.length).toBeGreaterThan(1)

    act(() => usePlaybackStore.getState().selectStep('does-not-exist', { seek: false }))
    expect(selected.result.current).toBeNull()

    act(() => usePlaybackStore.getState().seek(0))
    act(() => usePlaybackStore.getState().loadTrace({ ...trace, steps: [] }))
    expect(visible.result.current).toHaveLength(0)
    act(() => usePlaybackStore.getState().loadTrace(null))
    expect(visible.result.current).toHaveLength(0)
    expect(selected.result.current).toBeNull()
  })

  it('cycles preset speeds', () => {
    expect(nextSpeed(1, 1)).toBe(2)
    expect(nextSpeed(1, -1)).toBe(0.5)
    expect(nextSpeed(8, 1)).toBe(8)
    expect(nextSpeed(0.5, -1)).toBe(0.5)
    expect(nextSpeed(3, 1)).toBe(8)
    expect(nextSpeed(100, -1)).toBe(4)
  })
})
