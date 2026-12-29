import { availableParallelism } from 'node:os'

import { defineConfig, devices } from '@playwright/test'

// Each worker has a server to itself, so tests running at once never share records.
// Half the cores, because each test also keeps a browser and its server busy.
const WORKERS = Math.min(6, Math.max(2, Math.floor(availableParallelism() / 2)))
const FIRST_PORT = 8020

/** Which of the servers this process uses. Playwright sets it in workers, from 0. */
const worker = Number(process.env.TEST_PARALLEL_INDEX ?? 0)
if (worker >= WORKERS) throw new Error(`There are servers for only ${WORKERS} workers.`)

const address = (index: number) => `http://localhost:${FIRST_PORT + index}`

/** The address the browser uses, which is also the only origin its server takes changes from. */
export const origin = address(worker)

export default defineConfig({
  testDir: 'e2e',
  workers: WORKERS,
  // A file's tests may be split between the workers: each test sets up the records it needs.
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  // No traces unless asked for: recording them slows every test. See the README.
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin,
    viewport: { width: 390, height: 844 },
    // Only the tests for it have one, because it answers requests that the others look at.
    serviceWorkers: 'block',
  },
  webServer: Array.from({ length: WORKERS }, (_, index) => ({
    command: `node e2e/server.mjs ${FIRST_PORT + index}`,
    url: `${address(index)}/healthz`,
    reuseExistingServer: false,
    // Playwright kills the server outright by default, which would leave its folder behind.
    gracefulShutdown: { signal: 'SIGTERM' as const, timeout: 10_000 },
  })),
})
