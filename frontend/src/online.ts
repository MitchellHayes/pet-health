import { makeStore } from './store'

/**
 * Whether the server can be reached. The phone's own `navigator.onLine` says yes on Wi-Fi with no
 * internet, so it only prompts a look. What counts is whether requests are answered.
 */
const online = makeStore(true)

export const useOnline = online.use

/** How long to wait between looks while there is no connection, in ms. */
const LOOK_EVERY = 5_000
/** How long a look waits. With hardly any signal a request can hang for minutes. */
const WAIT = 10_000

let timer: ReturnType<typeof setTimeout> | undefined
let looking = false

/** Any answer will do, also one that says no. It never follows one to a sign-in page. */
async function look(): Promise<void> {
  if (looking) return
  looking = true
  clearTimeout(timer)
  try {
    await fetch('/api/me', { redirect: 'manual', signal: AbortSignal.timeout(WAIT) })
    online.set(true)
  } catch {
    online.set(false)
    timer = setTimeout(look, LOOK_EVERY)
  } finally {
    looking = false
  }
}

/** Every request says here whether it was answered. One that wasn't may have been bad luck. */
export function noteAnswer(answered: boolean): void {
  if (!answered) void look()
  else if (!online.get()) {
    clearTimeout(timer)
    online.set(true)
  }
}

/** Looks whenever the phone's connection changes. Call it once, when the app starts. */
export function watchConnection(): void {
  window.addEventListener('offline', () => void look())
  window.addEventListener('online', () => void look())
}
