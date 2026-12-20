import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import LandingPage from './LandingPage'

beforeAll(() => {
  // jsdom has no WebGL / 2D canvas, IntersectionObserver or matchMedia.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  class IO {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  }
  vi.stubGlobal('IntersectionObserver', IO)
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList,
  )
})

afterAll(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('LandingPage', () => {
  it('renders hero copy, CTAs and sections', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    )
    expect(
      screen.getByRole('heading', { level: 1, name: /Replay every step your agent takes/ }),
    ).toBeInTheDocument()
    const studioLinks = screen.getAllByRole('link', { name: /Open the studio/ })
    expect(studioLinks[0]).toHaveAttribute('href', '/studio')
    expect(screen.getAllByRole('link', { name: /View on GitHub/ })[0]).toHaveAttribute(
      'href',
      'https://github.com/efealco/agent-trace-studio',
    )
    for (const name of [/Every lens you need/, /three layers/, /Built with/]) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    }
    for (const f of ['Replay', 'Graph', 'Timeline', 'Analytics', 'Compare', 'Share via link']) {
      expect(screen.getByRole('heading', { level: 3, name: f })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Efe Alço' })).toHaveAttribute(
      'href',
      'https://efealco.tech',
    )
  })

  it('uses the static helix when WebGL is unavailable', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    )
    const visual = await screen.findByTestId('hero-visual', {}, { timeout: 8000 })
    expect(visual).toHaveAttribute('data-mode', 'static')
    expect(screen.getByRole('img', { name: /glowing helix/ })).toBeInTheDocument()
    // Give the idle callback a chance: it must not switch to 3D without WebGL.
    await new Promise((r) => setTimeout(r, 300))
    expect(visual).toHaveAttribute('data-mode', 'static')
    expect(document.querySelector('canvas')).toBeNull()
  })

  it('loads the live preview with a sample trace', async () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    )
    expect(await screen.findByTestId('live-preview', {}, { timeout: 8000 })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Multi-agent' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() =>
      expect(screen.getByRole('slider', { name: 'Preview playback position' })).toBeInTheDocument(),
    )
  })
})
