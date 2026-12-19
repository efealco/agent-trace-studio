// Capture docs/screenshot.png from a running server.
// Usage: npm run build && npx vite preview --base /agent-trace-studio/ &  node scripts/screenshot.mjs [url]
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const url = process.argv[2] ?? 'http://localhost:4173/agent-trace-studio/'
const LOCAL = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'

const browser = await chromium.launch(existsSync(LOCAL) ? { executablePath: LOCAL } : {})
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
await page.goto(`${url}studio?trace=sample-multi-agent-orchestrator&view=list`, {
  waitUntil: 'networkidle',
})
await page.getByTestId('step-list').waitFor()
// Jump to ~70% of the run, then select an interesting step.
const slider = page.getByRole('slider', { name: 'Playback position' })
const box = await slider.boundingBox()
await page.mouse.click(box.x + box.width * 0.72, box.y + box.height / 2)
await page.mouse.move(0, 0)
await page.waitForTimeout(600)
await page
  .getByRole('button', { name: /^Tool call: bash/ })
  .last()
  .click()
await page.waitForTimeout(700)
await page.screenshot({ path: 'docs/screenshot.png' })
await browser.close()
console.log('wrote docs/screenshot.png')
