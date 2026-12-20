import { defineConfig, devices } from '@playwright/test'
import { existsSync } from 'node:fs'

const PORT = Number(process.env.PW_PORT ?? 4173)
const BASE = '/agent-trace-studio/'

// Use the preinstalled Chromium when the bundled browser for this Playwright version is missing.
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const executablePath = !process.env.CI && existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : undefined

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE}`,
    trace: 'off',
    launchOptions: { executablePath },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npx vite build --base ${BASE} --outDir dist-e2e --emptyOutDir && npx vite preview --base ${BASE} --outDir dist-e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
