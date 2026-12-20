import { expect, test, type Page } from '@playwright/test'

function collectErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

test.describe('timeline, analytics and compare views', () => {
  test('timeline renders lanes, zooms, selects a bar and shows the critical path', async ({
    page,
  }) => {
    const errors = collectErrors(page)
    await page.goto('studio?trace=sample-multi-agent-orchestrator&view=timeline')
    const svg = page.getByTestId('timeline-svg')
    await expect(svg).toBeVisible()
    const agents = page.getByRole('list', { name: 'Agents' }).getByRole('button')
    await expect(agents).toHaveCount(4)
    await expect(page.getByTestId('timeline-axis')).toBeVisible()

    // Zoom in with the toolbar button.
    const zoom = page.getByTestId('timeline-zoom')
    await expect(zoom).toHaveText('1.0×')
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect(zoom).not.toHaveText('1.0×')
    await page.getByRole('button', { name: 'Fit to view' }).click()
    await expect(zoom).toHaveText('1.0×')

    // Hover shows a tooltip; clicking a bar selects the step in the inspector.
    const bar = svg.locator('[data-step-id="s33"]')
    await bar.hover()
    await expect(page.getByTestId('timeline-tooltip')).toContainText('bash result')
    await bar.click()
    await expect(
      page.getByTestId('inspector').getByRole('heading', { name: 'bash result' }),
    ).toBeVisible()

    // Critical path toggle explains itself.
    await page.getByRole('switch', { name: 'Critical path' }).click()
    const legend = page.getByTestId('critical-path-legend')
    await expect(legend).toBeVisible()
    await expect(legend).toContainText('orchestrator → load-tester → orchestrator')

    // Collapse an agent row.
    await agents.filter({ hasText: 'docs-auditor' }).click()
    await expect(agents.filter({ hasText: 'docs-auditor' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    expect(errors).toEqual([])
  })

  test('analytics shows KPIs, insights, charts and jumps to a step', async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('studio?trace=sample-failing-run-recovery&view=analytics')
    const kpis = page.getByTestId('analytics-kpis')
    await expect(kpis).toContainText('Total cost')
    await expect(kpis).toContainText('Cache hit rate')
    await expect(page.getByTestId('analytics-insights')).toContainText(
      '4 retries after failed tool calls',
    )
    await expect(page.getByTestId('analytics-insights')).toContainText('retry after a rate limit')
    await expect(page.getByRole('img', { name: /Cost over time/ })).toBeVisible()

    // Accessible data table toggle.
    await page.getByRole('button', { name: 'Show Tool latency as a table' }).click()
    await expect(
      page.getByTestId('analytics-latency').getByRole('cell', { name: 'stripe_list_payouts' }),
    ).toBeVisible()

    // Clicking the slowest step selects it.
    await page.getByRole('list', { name: 'Slowest steps' }).getByRole('button').first().click()
    await expect(
      page.getByTestId('inspector').getByRole('heading', { name: 'stripe_list_payouts failed' }),
    ).toBeVisible()
    expect(errors).toEqual([])
  })

  test('compare aligns two runs and switches the second trace', async ({ page }) => {
    const errors = collectErrors(page)
    await page.goto('studio?trace=sample-failing-run-recovery&view=compare')
    await expect(page.getByTestId('compare-a-title')).toContainText('Failing run')
    const picker = page.getByRole('combobox', { name: 'Trace to compare with' })
    await expect(picker).toHaveValue('sample-research-vector-dbs')
    await expect(page.getByTestId('delta-cost')).toContainText('$0.104')
    await expect(page.getByRole('img', { name: /Cumulative cost/ })).toBeVisible()

    const rows = page.getByRole('list', { name: 'Aligned steps' }).locator('[data-diff]')
    await expect(rows.first()).toHaveAttribute('data-diff', 'same')
    await page.getByRole('switch', { name: 'Only differences' }).click()
    await expect(rows.locator('xpath=self::*[@data-diff="same"]')).toHaveCount(0)
    await expect(rows.first()).not.toHaveAttribute('data-diff', 'same')

    await picker.selectOption('sample-coding-fix-test')
    await expect(page.getByTestId('compare')).toContainText('Coding: fixing a failing billing test')
    expect(errors).toEqual([])
  })
})
