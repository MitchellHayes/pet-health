import { useEffect, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router'

import { useMessage } from '../components/Message'
import { draft, returnTo } from '../storage'

/**
 * What is typed into forms lasts while the person stays on the page, and through signing in
 * again. Any other way of opening a form starts it fresh. It is kept here and also in storage,
 * which is all that is left after signing in.
 *
 * A form's tries, the saves that may have worked without an answer, are kept beside its typing
 * and share its fate. Without them the same typing could be saved a second time.
 */
const kept = new Map<string, unknown>()
/** Goes up each time a page is opened. What an earlier opening left behind is not touched. */
let opening = 0
/** The entry in the browser's history that is shown, and its path. */
let shown: { key: string; pathname: string } | null = null
/** Whether the app has come back from signing in, so that storage may be read. */
let resumed = false
let announced = false

const triesKey = (key: string) => `${key}:tries`

function find(key: string): unknown {
  return kept.has(key) ? kept.get(key) : resumed ? draft.get(key) : null
}

function keep(key: string, value: unknown): void {
  kept.set(key, value)
  draft.set(key, value)
}

function forget(key: string): void {
  kept.delete(key)
  draft.clear(key)
}

/** Call before the app renders. After signing in, it goes back to the page that was left. */
export function resume(): void {
  const address = ownAddress(returnTo.get())
  returnTo.clear()
  kept.clear()
  opening++
  shown = null
  announced = false
  resumed = address !== null
  if (address === null) draft.clearAll()
  else window.history.replaceState(null, '', address)
}

/** Call right before going to the sign-in page. */
export function leaveToSignIn(): void {
  kept.forEach((value, key) => draft.set(key, value))
  returnTo.set(window.location.pathname + window.location.search)
}

/**
 * Forgets what was typed whenever a page is opened, even the same one again. Only replacing the
 * address, as picking something on the Add screen does, stays on the page. Call it in what is
 * around every page: that renders first, so a form never sees what was typed before.
 */
export function useForgetDrafts(): void {
  const { key, pathname } = useLocation()
  const isReplaced = useNavigationType() === 'REPLACE'
  if (shown?.key === key) return
  const isNew = shown !== null && (!isReplaced || shown.pathname !== pathname)
  shown = { key, pathname }
  if (!isNew) return
  opening++
  resumed = false
  kept.clear()
  draft.clearAll()
  returnTo.clear()
}

/** Changes each time a page is opened. As a `key`, it makes a form start fresh then. */
export function useOpening(): number {
  useLocation()
  return opening
}

/** Whether a form with this key would open with something typed in it. */
export function hasDraft(key: string): boolean {
  return find(key) !== null
}

type Draft = {
  restored: boolean
  /** Forgets what is kept, once it has been saved. */
  clear(): void
  /** The saves that may have worked, as whoever saves describes them. */
  tries<Try>(): Try[]
  setTries(tries: unknown[]): void
}

/** Like `useState`, for what is typed into a form. */
export function useDraft<T>(key: string, initial: T): [T, (next: T) => void, Draft] {
  const message = useMessage()
  const [start] = useState(() => {
    const found = find(key) as T | null
    return {
      opening,
      value: found === null ? initial : withDefaults(initial, found),
      restored: found !== null && !kept.has(key),
    }
  })
  const [value, setValue] = useState(start.value)
  // Its own copy too, because a save can end after the page has gone.
  const [tries] = useState(() => ({ current: (find(triesKey(key)) ?? []) as unknown[] }))
  const isCurrent = () => start.opening === opening

  useEffect(() => {
    if (!start.restored) return
    if (!kept.has(key)) kept.set(key, start.value)
    // A page can have several drafts, and once is enough.
    if (announced) return
    announced = true
    message.show('We kept what you typed')
  }, [key, start, message])

  return [
    value,
    (next) => {
      if (isCurrent()) keep(key, next)
      setValue(next)
    },
    {
      restored: start.restored,
      clear() {
        if (!isCurrent()) return
        forget(key)
        forget(triesKey(key))
      },
      tries: <Try,>() => tries.current as Try[],
      setTries(next) {
        tries.current = next
        if (isCurrent()) keep(triesKey(key), next)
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
