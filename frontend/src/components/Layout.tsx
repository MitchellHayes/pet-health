import { NavLink, Outlet, useLocation } from 'react-router'

import { openedFrom } from '../forms/openedFrom'
import { usePending } from '../forms/pending'
import { useForgetDrafts } from '../forms/useDraft'
import { useOnline } from '../online'
import { MessageRegion } from './Message'

/** The forms for one record. They have a way out of their own, and no tab bar. */
const RECORD_FORMS = [/^\/add\/?$/, /^\/(events|visits|weights)\/[^/]+\/?$/]

/** A file, and logging from one. They have a way back, and messages stay at the bottom. */
const PAPERWORK = /^\/documents\/[^/]+(\/log)?\/?$/

/** What is around every screen. */
export function Layout() {
  useForgetDrafts()
  const { pathname } = useLocation()
  const isForm = RECORD_FORMS.some((path) => path.test(pathname))
  const isPaperwork = PAPERWORK.test(pathname)
  return (
    <div className="app">
      <main>
        <Outlet />
      </main>
      {/* The same elements everywhere, so that a message shown while leaving a form is announced. */}
      <div className={isForm ? 'dock on-form' : isPaperwork ? 'dock no-tabs' : 'dock'}>
        <OfflineNote />
        <MessageRegion />
        {!isForm && !isPaperwork && <TabBar />}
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

/** The icons are from the drawings. NavLink marks the current tab with `aria-current`. */
function TabBar() {
  const pending = usePending()
  // On a dog's page, what is added is for that dog.
  const dog = useLocation().pathname.match(/^\/dogs\/(\d+)\/?$/)?.[1]
  return (
    <nav aria-label="Main" className="tab-bar">
      <div className="tabs">
        <NavLink to="/" end>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 11 L12 4 L20 11 V19 Q20 20 19 20 H5 Q4 20 4 19Z" />
          </svg>
          Today
        </NavLink>
        <NavLink to="/dogs">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <ellipse cx="6" cy="11" rx="1.8" ry="2.4" />
            <ellipse cx="10" cy="6.5" rx="1.8" ry="2.4" />
            <ellipse cx="14.5" cy="6.5" rx="1.8" ry="2.4" />
            <ellipse cx="18.5" cy="11" rx="1.8" ry="2.4" />
            <path d="M12.25 12 Q17 15.5 15.5 18.5 Q14 19.8 12.25 19 Q10.5 19.8 9 18.5 Q7.5 15.5 12.25 12Z" />
          </svg>
          Dogs
        </NavLink>
        <NavLink to="/proof">
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3.5 L19 6 V12 Q19 17.5 12 20.5 Q5 17.5 5 12 V6Z M9 12 L11.2 14.2 L15 10" />
          </svg>
          Proof
        </NavLink>
      </div>
      {/* Never replaced, even on the same address: that is what opens a fresh form. */}
      <NavLink
        to={dog ? `/add?dog=${dog}` : '/add'}
        state={dog ? openedFrom(dog) : undefined}
        replace={false}
        aria-label="Add a record"
        className="add"
        aria-disabled={pending || undefined}
        onClick={(event) => {
          if (pending) event.preventDefault()
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4 V20 M4 12 H20" />
        </svg>
      </NavLink>
    </nav>
  )
}
