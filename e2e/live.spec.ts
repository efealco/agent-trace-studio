import { expect, test, type Page, type Route } from '@playwright/test'

function trackErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return errors
}

async function runDemo(page: Page) {
  await page.goto('studio?view=live')
  await expect(page.getByRole('region', { name: 'Run an agent' })).toBeVisible()
  await expect(page.getByText('Simulated run.', { exact: false }).first()).toBeVisible()
  await page.getByRole('tab', { name: '4×' }).click()
  await page.getByTestId('live-run-button').click()
  await expect(page.getByTestId('live-feed')).toBeVisible()
  await expect(page.getByTestId('live-complete')).toBeVisible({ timeout: 45_000 })
}

test.describe('live run', () => {
  test.describe.configure({ timeout: 90_000 })

  test('simulated demo run streams, completes and lands in the library', async ({ page }) => {
    const errors = trackErrors(page)
    await runDemo(page)
    const feed = page.getByTestId('live-feed')
    await expect(feed.getByText('search_docs', { exact: true })).toBeVisible()
    await expect(feed.getByText('run_js', { exact: true })).toBeVisible()
    await expect(feed.getByText('Memory for 40M × 1536 embeddings')).toBeVisible()
    await expect(page.getByTestId('live-complete')).toContainText('Run complete')
    await expect(page.getByTestId('live-cost')).not.toHaveText('$0.00')

    // In the library and selected in the studio.
    await expect(page.getByRole('button', { name: 'Select trace' })).toContainText('Simulated run')
    await expect(page.getByRole('navigation', { name: 'Traces' })).toContainText('Simulated run')

    // Other views follow: the Steps view lists the recorded steps.
    await page.getByTestId('live-complete').getByRole('button', { name: 'Steps' }).click()
    await expect(page).toHaveURL(/view=list/)
    await expect(page.getByRole('button', { name: /^Tool call: run_js/ }).first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('share link round-trips a trace through the URL hash', async ({ page, browser }) => {
    const errors = trackErrors(page)
    await runDemo(page)
    await page.getByRole('button', { name: 'Share link' }).click()
    const link = page.getByTestId('share-link')
    await expect(link).toHaveValue(/studio\?view=live#t=[A-Za-z0-9_-]+$/)
    const url = await link.inputValue()
    expect(errors).toEqual([])

    // A fresh visitor (empty library) opens the link.
    const context = await browser.newContext()
    const other = await context.newPage()
    const otherErrors = trackErrors(other)
    await other.goto(url)
    await expect(other.getByText(/Opened shared trace/)).toBeVisible()
    await expect(other.getByRole('button', { name: 'Select trace' })).toContainText('Simulated run')
    await expect(other).not.toHaveURL(/#t=/)
    await other.getByRole('tab', { name: /Steps/ }).click()
    await other.locator('body').click({ position: { x: 5, y: 400 } })
    await other.keyboard.press('Shift+ArrowRight') // jump to the end of the run
    await expect(
      other.getByRole('button', { name: /^Tool call: calculator/ }).first(),
    ).toBeVisible()
    expect(otherErrors).toEqual([])
    await context.close()
  })

  test('live run against a mocked api.anthropic.com produces a tool call', async ({ page }) => {
    const errors = trackErrors(page)
    const bodies: Record<string, unknown>[] = []
    let keyHeader = ''
    const cors = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST, OPTIONS',
    }
    await page.route('https://api.anthropic.com/**', async (route: Route) => {
      const req = route.request()
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const headers = req.headers()
      keyHeader = headers['x-api-key'] ?? headers['authorization'] ?? ''
      const body = req.postDataJSON() as Record<string, unknown>
      bodies.push(body)
      return route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'text/event-stream' },
        body: sse(bodies.length === 1 ? toolTurn() : answerTurn()),
      })
    })

    await page.goto('studio?view=live')
    await page.getByRole('tab', { name: /Your API key/ }).click()
    await expect(page.getByText('sent only to', { exact: false })).toBeVisible()
    await page.getByLabel('Anthropic API key').fill('sk-ant-api03-e2e-test-key-not-real-0000000000')
    await page.getByLabel('Task').fill('What is 6 times 7? Use the calculator.')
    await page.getByTestId('live-run-button').click()

    const feed = page.getByTestId('live-feed')
    await expect(page.getByTestId('live-complete')).toContainText('Run complete', {
      timeout: 20_000,
    })
    await expect(feed.getByText('calculator', { exact: true })).toBeVisible()
    await expect(
      feed
        .getByText('The answer is **42**', { exact: false })
        .or(feed.getByText('The answer is 42')),
    ).toBeVisible()
    await expect(feed.getByText('"result"')).toBeVisible()

    expect(bodies).toHaveLength(2)
    expect(bodies[0]).toMatchObject({
      model: 'claude-opus-5-5',
      stream: true,
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: 'medium' },
    })
    expect(keyHeader).toContain('sk-ant-api03-e2e-test-key-not-real')
    const turn2 = bodies[1]!.messages as {
      role: string
      content: { type: string; content?: string }[]
    }[]
    expect(turn2[2]!.content[0]).toMatchObject({
      type: 'tool_result',
      content: '{"expression":"6 * 7","result":42}',
    })
    // The key lives in sessionStorage only.
    expect(await page.evaluate(() => JSON.stringify(localStorage).includes('sk-ant'))).toBe(false)
    expect(errors).toEqual([])
  })
})

/* ------------------------------------------------------------ SSE fixtures */

function sse(events: Record<string, unknown>[]): string {
  return events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join('')
}

const usage = (input: number, output: number, read: number, write: number) => ({
  input_tokens: input,
  output_tokens: output,
  cache_read_input_tokens: read,
  cache_creation_input_tokens: write,
})

function start(id: string, u: ReturnType<typeof usage>) {
  return {
    type: 'message_start',
    message: {
      id,
      type: 'message',
      role: 'assistant',
      model: 'claude-opus-5-5',
      content: [],
      stop_reason: null,
      stop_sequence: null,
      usage: u,
    },
  }
}

function toolTurn() {
  return [
    start('msg_e2e_1', usage(20, 1, 0, 1800)),
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'thinking', thinking: '', signature: '' },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'thinking_delta', thinking: 'Use the calculator for 6 × 7.' },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'signature_delta', signature: 'sig-e2e' },
    },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'content_block_start',
      index: 1,
      content_block: { type: 'tool_use', id: 'toolu_e2e_1', name: 'calculator', input: {} },
    },
    {
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'input_json_delta', partial_json: '{"expression":' },
    },
    {
      type: 'content_block_delta',
      index: 1,
      delta: { type: 'input_json_delta', partial_json: '"6 * 7"}' },
    },
    { type: 'content_block_stop', index: 1 },
    {
      type: 'message_delta',
      delta: { stop_reason: 'tool_use', stop_sequence: null },
      usage: { output_tokens: 48 },
    },
    { type: 'message_stop' },
  ]
}

function answerTurn() {
  return [
    start('msg_e2e_2', usage(12, 1, 1800, 90)),
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: 'The answer is ' },
    },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '**42**.' } },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 9 },
    },
    { type: 'message_stop' },
  ]
}
