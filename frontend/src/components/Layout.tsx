import { NavLink, Outlet, useLocation } from 'react-router'

import { usePending } from '../forms/pending'
import { useForgetDrafts } from '../forms/useDraft'
import { useOnline } from '../online'
import { MessageRegion } from './Message'

/** What is around every screen. */
export function Layout() {
  useForgetDrafts()
  return (
    <div className="app">
      <main>
        <Outlet />
      </main>
      <div className="dock">
        <OfflineNote />
        <MessageRegion />
        <TabBar />
      </div>
    </div>
  )
}

/** Why every save button is disabled. The proof screens have none, and say what they have saved. */
function OfflineNote() {
  const online = useOnline()
  const { pathname } = useLocation()
  return (
    <div aria-live="polite">
      {!online && !pathname.startsWith('/proof') && (
        <p className="offline-note">You're offline, so nothing can be saved.</p>
      )}
    </div>
  )
}

/** The icons are from the mockups. NavLink marks the current tab with `aria-current`. */
function TabBar() {
  const pending = usePending()
  return (
    <nav aria-label="Main" className="tabs">
      <NavLink to="/" end>
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path className="home" d="M3 11 L12 3 L21 11 V20 Q21 21 20 21 H4 Q3 21 3 20Z" />
        </svg>
        Today
      </NavLink>
      <NavLink to="/dogs">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <ellipse cx="6" cy="11" rx="2" ry="2.6" />
          <ellipse cx="10" cy="6" rx="2" ry="2.6" />
          <ellipse cx="15" cy="6" rx="2" ry="2.6" />
          <ellipse cx="19" cy="11" rx="2" ry="2.6" />
          <path d="M12.5 12 Q18 16 16 19 Q14 20.5 12.5 19.5 Q11 20.5 9 19 Q7 16 12.5 12Z" />
        </svg>
        Dogs
      </NavLink>
      {/* Never replaced, even on the same address: that is what opens a fresh form. */}
      <NavLink
        to="/add"
        replace={false}
        aria-label="Add a record"
        className="add"
        aria-disabled={pending || undefined}
        onClick={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
          <path d="M13 4 V22 M4 13 H22" />
        </svg>
      </NavLink>
      <NavLink to="/proof">
        <svg className="round" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 3 H14 L19 8 V21 H6Z M14 3 V8 H19 M9 13 H16 M9 17 H14" />
        </svg>
        Proof
      </NavLink>
    </nav>
  )
}
