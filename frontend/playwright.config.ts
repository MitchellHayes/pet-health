import { defineConfig, devices } from '@playwright/test'

const DEFAULT_PORT = 8020
const port = Number(process.env.E2E_PORT ?? DEFAULT_PORT)

/** The address the browser uses, which is also the only origin the server takes changes from. */
export const origin = `http://localhost:${port}`

export default defineConfig({
  testDir: 'e2e',
  // A run empties its folder first, so runs side by side can't share one.
  outputDir: port === DEFAULT_PORT ? 'test-results' : `test-results-${port}`,
  // The tests of a run share one server and its database.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node e2e/server.mjs',
    env: { E2E_PORT: String(port) },
    url: `${origin}/healthz`,
    reuseExistingServer: false,
    // Playwright kills the server outright by default, which would leave its folder behind.
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  },
})
