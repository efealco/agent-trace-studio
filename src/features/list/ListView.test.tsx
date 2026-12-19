import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { usePlaybackStore } from '@/core/playback/store'
import { getSampleTraces } from '@/core/traces/samples'
import ListView from './ListView'
import { Inspector } from '@/features/inspector'

describe('ListView + Inspector', () => {
  it('shows visible steps, filters them and selects into the inspector', async () => {
    Element.prototype.scrollIntoView = () => {}
    const trace = getSampleTraces().find((t) => t.id === 'sample-coding-fix-test')!
    act(() => usePlaybackStore.getState().loadTrace(trace))
    render(
      <>
        <ListView />
        <Inspector />
      </>,
    )
    const list = screen.getByRole('list', { name: 'Trace steps' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)

    act(() => usePlaybackStore.getState().seek(usePlaybackStore.getState().durationMs))
    expect(within(list).getAllByRole('listitem')).toHaveLength(trace.steps.length)

    await userEvent.click(screen.getByRole('button', { name: 'Tools' }))
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem').length).toBeLessThan(trace.steps.length),
    )

    const firstCall = within(list).getAllByRole('button', { name: /^Tool call: bash/ })[0]!
    await userEvent.click(firstCall)
    const inspector = screen.getByTestId('inspector')
    expect(await within(inspector).findByText('Jump to result')).toBeInTheDocument()
    expect(within(inspector).getByRole('heading', { name: 'bash' })).toBeInTheDocument()

    await userEvent.type(screen.getByRole('searchbox', { name: /filter steps/i }), 'zzzz-not-found')
    expect(screen.getByText('No steps match this filter.')).toBeInTheDocument()
  })
})
