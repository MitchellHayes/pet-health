// Serves the built app from an empty database in a temporary folder, which it deletes on exit.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const command = fileURLToPath(new URL('../../backend/.venv/bin/pet-health', import.meta.url))
const port = process.argv[2]
if (!port) throw new Error('Usage: node e2e/server.mjs <port>')
const folder = mkdtempSync(join(tmpdir(), 'pet-health-e2e-'))
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))

const options = {
  // The backend reads .env from the folder it starts in, and this one has none.
  cwd: folder,
  // Only these settings, so that none are picked up from the shell either.
  env: {
    PATH: process.env.PATH,
    AUTH_MODE: 'dev',
    HOST: '127.0.0.1',
    PORT: port,
    DATA_DIR: join(folder, 'data'),
    APP_ORIGIN: `http://localhost:${port}`,
    // For a test that changes the build.
    ...(process.env.FRONTEND_DIR && { FRONTEND_DIR: process.env.FRONTEND_DIR }),
  },
  stdio: 'inherit',
}

const migrated = spawnSync(command, ['migrate'], options)
if (migrated.error) console.error(`Could not run ${command}: ${migrated.error.message}`)
if (migrated.status !== 0) process.exit(1)

const server = spawn(command, ['serve'], options)
server.on('exit', (code) => process.exit(code ?? 0))
// Wait for the server to stop, so that it isn't still writing to the folder.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => server.kill('SIGTERM'))
