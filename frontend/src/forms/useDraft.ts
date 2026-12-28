import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'

import { useMessage } from '../components/Message'
import { draft, returnTo } from '../storage'

/**
 * What is typed into forms lasts while the person stays on the page, and through signing in
 * again. Any other way of opening a form starts it fresh. It is kept here and also in storage,
 * which is all that is left after signing in.
 */
const typed = new Map<string, unknown>()
/** The path that what was typed belongs to. */
let page = window.location.pathname
/** Whether the app has come back to `page` from signing in, so that storage may be read. */
let resumed = false
let announced = false

/** Call before the app renders. After signing in, it goes back to the page that was left. */
export function resume(): void {
  const address = ownAddress(returnTo.get())
  returnTo.clear()
  typed.clear()
  announced = false
  resumed = address !== null
  if (address === null) draft.clearAll()
  else window.history.replaceState(null, '', address)
  page = window.location.pathname
}

/** Call right before going to the sign-in page. */
export function leaveToSignIn(): void {
  typed.forEach((value, key) => draft.set(key, value))
  returnTo.set(window.location.pathname + window.location.search)
}

/** Forgets what was typed once the person goes to another page. For what is around them all. */
export function useForgetDrafts(): void {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname === page) return
    page = pathname
    resumed = false
    typed.clear()
    draft.clearAll()
    returnTo.clear()
  }, [pathname])
}

/** Like `useState`, for what is typed into a form. `clear` it once it has been saved. */
export function useDraft<T>(
  key: string,
  initial: T,
): [T, (next: T) => void, { restored: boolean; clear(): void }] {
  const message = useMessage()
  const [start] = useState(() => {
    // On the way to a new page, before what was typed on the last one is forgotten.
    if (window.location.pathname !== page) return { value: initial, restored: false }
    if (typed.has(key)) return { value: typed.get(key) as T, restored: false }
    const stored = resumed ? draft.get<T>(key) : null
    return stored === null
      ? { value: initial, restored: false }
      : { value: withDefaults(initial, stored), restored: true }
  })
  const [value, setValue] = useState(start.value)

  useEffect(() => {
    if (!start.restored) return
    typed.set(key, start.value)
    // A page can have several drafts, and once is enough.
    if (announced) return
    announced = true
    message.show('We kept what you typed')
  }, [key, start, message])

  return [
    value,
    (next) => {
      typed.set(key, next)
      draft.set(key, next)
      setValue(next)
    },
    {
      restored: start.restored,
      clear() {
        typed.delete(key)
        draft.clear(key)
      },
    },
  ]
}

/** A draft stored by an older version of the app may lack a field. */
function withDefaults<T>(initial: T, stored: T): T {
  const areObjects = [initial, stored].every((each) => typeof each === 'object' && each !== null)
  return areObjects ? { ...initial, ...stored } : stored
}

/** The address, if it is a page of this app. Whatever else is stored must never be opened. */
function ownAddress(path: string | null): string | null {
  if (!path?.startsWith('/')) return null
  try {
    const url = new URL(path, window.location.origin)
    // A path that starts with two slashes would be read as another host.
    return url.origin === window.location.origin && !url.pathname.startsWith('//') ? url.href : null
  } catch {
    return null
  }
}
