// Runs the backend and Vite together for local work. When one stops, so does the other.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// The backend looks for .env and DATA_DIR in the folder it starts in.
const root = fileURLToPath(new URL('..', import.meta.url))
const frontend = fileURLToPath(new URL('.', import.meta.url))

const children = new Set()
let stopping = false

function start(name, command, args, cwd, hint) {
  const child = spawn(command, args, { cwd, stdio: 'inherit' })
  children.add(child)
  child.on('error', () => {
    console.error(`Could not start the ${name}. ${hint}`)
    children.delete(child)
    stop(1)
  })
  child.on('exit', (code) => {
    children.delete(child)
    if (!stopping) console.error(`The ${name} stopped, so everything is stopping.`)
    stop(code ?? 1)
  })
}

function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
}

// Ctrl+C reaches the children too. Handling it here lets this script wait for them.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0))

const vite = fileURLToPath(new URL('node_modules/vite/bin/vite.js', import.meta.url))
const setup = 'Follow "First-time setup" in the README.'
start('backend', `${root}backend/.venv/bin/pet-health`, ['serve'], root, setup)
start('frontend', process.execPath, [vite, ...process.argv.slice(2)], frontend, setup)
