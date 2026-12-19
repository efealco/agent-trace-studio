import { expect, test } from '@playwright/test'

test.describe('studio', () => {
  test('replays a sample trace and inspects a step', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

    await page.goto('studio')
    await expect(page.getByRole('navigation', { name: 'Traces' })).toBeVisible()

    // Pick a sample from the sidebar.
    await page.getByRole('button', { name: /Coding: fixing a failing billing test/ }).click()
    await expect(page).toHaveURL(/trace=sample-coding-fix-test/)

    const steps = page.getByRole('list', { name: 'Trace steps' }).getByRole('listitem')
    await expect(steps).toHaveCount(1)

    // Press play at 8x and watch steps appear.
    await page.getByRole('button', { name: 'Playback speed 1x' }).click() // 2x
    await page.keyboard.press(']') // 4x
    await page.keyboard.press(']') // 8x
    await page.getByTestId('play-button').click()
    await expect.poll(async () => steps.count(), { timeout: 15_000 }).toBeGreaterThan(5)
    await page.keyboard.press('Space') // pause

    // Select a tool call; the inspector shows its details.
    await page
      .getByRole('button', { name: /^Tool call: bash/ })
      .first()
      .click()
    const inspector = page.getByTestId('inspector')
    await expect(inspector.getByRole('heading', { name: 'bash' })).toBeVisible()
    await expect(inspector.getByText('Input', { exact: true })).toBeVisible()
    await expect(
      inspector.getByText('pnpm --filter @acme/billing test', { exact: false }).first(),
    ).toBeVisible()

    // Keyboard: step forward moves the playback clock.
    const slider = page.getByRole('slider', { name: 'Playback position' })
    const before = Number(await slider.getAttribute('aria-valuenow'))
    await page.locator('body').click({ position: { x: 5, y: 400 } })
    await page.keyboard.press('ArrowRight')
    await expect
      .poll(async () => Number(await slider.getAttribute('aria-valuenow')))
      .toBeGreaterThan(before)

    expect(errors).toEqual([])
  })

  test('command palette switches views', async ({ page }) => {
    await page.goto('studio')
    await expect(page.getByTestId('step-list')).toBeVisible()
    await page.keyboard.press('ControlOrMeta+k')
    const input = page.getByRole('combobox', { name: 'Command' })
    await expect(input).toBeVisible()
    await input.fill('timeline')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/view=timeline/)
    await expect(page.getByRole('tab', { name: /Timeline/ })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  test('landing links to the studio and deep links work', async ({ page }) => {
    await page.goto('./')
    await page.getByRole('link', { name: /Open the studio/ }).click()
    await expect(page).toHaveURL(/\/studio/)
    await page.goto('studio?trace=sample-failing-run-recovery&view=list')
    await expect(page.getByRole('button', { name: 'Select trace' })).toContainText('Failing run')
  })
})
