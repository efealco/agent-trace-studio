import { expect, test, type Page } from '@playwright/test'

function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

test.describe('landing', () => {
  test('hero renders, visual is present and the CTA opens the studio', async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('./')
    await expect(
      page.getByRole('heading', { level: 1, name: /Replay every step your agent takes/ }),
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'View on GitHub' }).first()).toHaveAttribute(
      'href',
      'https://github.com/efealco/agent-trace-studio',
    )

    // Either the live WebGL canvas or the static SVG fallback (headless may lack WebGL).
    const visual = page.getByTestId('hero-visual')
    await expect(visual).toBeAttached()
    await expect(visual.locator('canvas, svg[role="img"]').first()).toBeAttached()

    // Live preview plays a sample on its own clock.
    const preview = page.getByTestId('live-preview')
    await preview.scrollIntoViewIfNeeded()
    await expect
      .poll(() => preview.getByRole('list', { name: 'Preview steps' }).locator('li').count(), {
        timeout: 10_000,
      })
      .toBeGreaterThan(1)

    await page.mouse.wheel(0, -100_000)
    await page
      .getByRole('link', { name: /Open the studio/ })
      .first()
      .click()
    await expect(page).toHaveURL(/\/studio/)
    await expect(page.getByTestId('step-list')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('static fallback path renders without errors', async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('./?hero=static')
    const visual = page.getByTestId('hero-visual')
    await expect(visual).toHaveAttribute('data-mode', 'static')
    await expect(visual.getByRole('img', { name: /glowing helix/ })).toBeVisible()
    await page.waitForTimeout(1500)
    await expect(visual).toHaveAttribute('data-mode', 'static')
    expect(await page.locator('canvas').count()).toBe(0)
    expect(errors).toEqual([])
  })

  test('reduced motion uses the static visual', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' })
    const page = await context.newPage()
    const errors = collectErrors(page)
    await page.goto('./')
    await expect(page.getByTestId('hero-visual')).toHaveAttribute('data-mode', 'static')
    await page.waitForTimeout(1500)
    expect(await page.locator('canvas').count()).toBe(0)
    expect(errors).toEqual([])
    await context.close()
  })

  test('forced 3D scene renders without console errors', async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('./?hero=3d')
    const visual = page.getByTestId('hero-visual')
    // Software WebGL may be unavailable in some headless setups; then the fallback must hold.
    await expect
      .poll(() => visual.getAttribute('data-mode'), { timeout: 15_000 })
      .toMatch(/^(3d|static)$/)
    await expect(visual.locator('canvas, svg[role="img"]').first()).toBeAttached()
    expect(errors).toEqual([])
  })
})
