import { expect, test } from '@playwright/test'

test.describe('graph view', () => {
  test('animates with playback and selects into the inspector', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

    await page.goto('studio?trace=sample-multi-agent-orchestrator&view=graph')
    const canvas = page.getByTestId('graph-canvas')
    await expect(canvas).toBeVisible()
    await expect(page.getByRole('tab', { name: /Graph/ })).toHaveAttribute('aria-selected', 'true')

    // Swimlanes: one per agent.
    for (const agent of ['orchestrator', 'security-reviewer', 'docs-auditor', 'load-tester']) {
      await expect(canvas.getByTitle(agent, { exact: true })).toBeVisible()
    }

    // At the start only the first step is active; the rest are ghosted.
    const active = canvas.locator('[data-testid="graph-node"]:not([data-state="future"])')
    await expect(canvas.locator('[data-testid="graph-node"][data-state="current"]')).toHaveCount(1)
    const before = await active.count()

    // Play at 8x and watch nodes activate.
    await page.getByRole('button', { name: 'Playback speed 1x' }).click() // 2x
    await page.keyboard.press(']') // 4x
    await page.keyboard.press(']') // 8x
    await page.getByTestId('play-button').click()
    await expect.poll(async () => active.count(), { timeout: 15_000 }).toBeGreaterThan(before + 5)
    await page.keyboard.press('Space') // pause

    // Clicking an active node in view selects it in the inspector.
    const id = await canvas.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const nodes = [...el.querySelectorAll('[data-testid="graph-node"]')]
      const inView = nodes.filter((n) => {
        const r = n.getBoundingClientRect()
        return (
          n.getAttribute('data-state') !== 'future' &&
          n.getAttribute('aria-pressed') !== 'true' &&
          r.left >= box.left &&
          r.right <= box.right &&
          r.top >= box.top &&
          r.bottom <= box.bottom
        )
      })
      return inView[0]?.getAttribute('data-step-id') ?? null
    })
    expect(id).not.toBeNull()
    const node = canvas.locator(`[data-step-id="${id}"]`)
    const label = (await node.getAttribute('aria-label'))!
    await node.click()
    await expect(node).toHaveAttribute('aria-pressed', 'true')
    const title = label.slice(label.indexOf(':') + 2, label.lastIndexOf(','))
    const inspector = page.getByTestId('inspector')
    await expect(inspector.getByRole('heading', { name: title, exact: true })).toBeVisible()

    // Keyboard navigation moves the selection along the lane.
    await canvas.focus()
    await page.keyboard.press('ArrowRight')
    await expect(node).toHaveAttribute('aria-pressed', 'false')
    await expect(canvas.locator('[data-testid="graph-node"][aria-pressed="true"]')).toHaveCount(1)

    expect(errors).toEqual([])
  })
})
