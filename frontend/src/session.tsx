import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { SessionExpiredError } from './api'
import { leaveToSignIn } from './forms/useDraft'

type Session = {
  /** Whether the error means the session has expired. If so, it also opens the notice. */
  check(error: unknown): boolean
}

const SessionContext = createContext<Session | null>(null)

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (session === null) throw new Error('useSession needs a SessionProvider')
  return session
}

export function SessionProvider({ children }: { children: ReactNode }) {
  // Counted, so that failing again brings focus back to a notice that is already open.
  const [failures, setFailures] = useState(0)

  const check = useCallback((error: unknown) => {
    if (!(error instanceof SessionExpiredError)) return false
    setFailures((count) => count + 1)
    return true
  }, [])
  const session = useMemo(() => ({ check }), [check])

  return (
    <SessionContext value={session}>
      {failures > 0 && <SessionNotice failures={failures} />}
      {children}
    </SessionContext>
  )
}

function SessionNotice({ failures }: { failures: number }) {
  const notice = useRef<HTMLElement>(null)

  useEffect(() => notice.current?.focus(), [failures])

  function signIn() {
    leaveToSignIn()
    // A page load, not a fetch, so that Cloudflare can show its sign-in page.
    window.location.assign('/api/sign-in')
  }

  return (
    <section ref={notice} tabIndex={-1} aria-labelledby="session-notice" className="card session-notice">
      <h2 id="session-notice">Your session has expired</h2>
      <button type="button" className="button" onClick={signIn}>
        Sign in again
      </button>
    </section>
  )
}
