import { useEffect, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router'

import { useMessage } from '../components/Message'
import { draft, lastTyped, returnTo } from '../storage'

/**
 * What is typed into forms lasts while the person stays on the page, and through signing in
 * again or loading the same page again, which phones do by themselves. Any other way of opening
 * a form starts it fresh. It is kept here and also in storage, which is all that is left after
 * a page load, and which counts for a day.
 *
 * A form's tries, the saves that may have worked without an answer, are kept beside its typing
 * and share its fate. Without them the same typing could be saved a second time.
 */
const kept = new Map<string, unknown>()
/** Goes up each time a page is opened. What an earlier opening left behind is not touched. */
let opening = 0
/** The entry in the browser's history that is shown, and its path. */
let shown: { key: string; pathname: string } | null = null
/** Whether this page load goes on from where typing was left, so that storage may be read. */
let resumed = false
let announced = false

/** How long typing is worth coming back to after a page load, in ms. */
const KEPT_FOR = 24 * 60 * 60 * 1000

const here = () => window.location.pathname + window.location.search

const triesKey = (key: string) => `${key}:tries`

function find(key: string): unknown {
  return kept.has(key) ? kept.get(key) : resumed ? draft.get(key) : null
}

function keep(key: string, value: unknown): void {
  kept.set(key, value)
  draft.set(key, value)
  lastTyped.set(here(), Date.now())
}

function forget(key: string): void {
  kept.delete(key)
  draft.clear(key)
}

function forgetAll(): void {
  kept.clear()
  draft.clearAll()
  lastTyped.clear()
  returnTo.clear()
}

/**
 * Call before the app renders. After signing in, it goes back to the page that was left. That
 * page, or one that is only loaded again, gets what was typed back unless it is too old.
 */
export function resume(): void {
  const last = lastTyped.get()
  const isRecent = last !== null && Date.now() - last.at < KEPT_FOR
  const address = isRecent ? ownAddress(returnTo.get()) : null
  returnTo.clear()
  kept.clear()
  opening++
  shown = null
  announced = false
  resumed = address !== null || (isRecent && last.address === here())
  if (!resumed) forgetAll()
  else if (address !== null) window.history.replaceState(null, '', address)
}

/** Call right before going to the sign-in page. */
export function leaveToSignIn(): void {
  kept.forEach((value, key) => draft.set(key, value))
  // Also with nothing typed, because the page to go back to is worth as little after a day.
  lastTyped.set(here(), Date.now())
  returnTo.set(here())
}

/**
 * Forgets what was typed whenever a page is opened, even the same one again. Only replacing the
 * address, as picking something on the Add screen does, stays on the page. Call it in what is
 * around every page: that renders first, so a form never sees what was typed before.
 */
export function useForgetDrafts(): void {
  const { key, pathname, search } = useLocation()
  const isReplaced = useNavigationType() === 'REPLACE'
  if (shown?.key === key) return
  const isNew = shown !== null && (!isReplaced || shown.pathname !== pathname)
  shown = { key, pathname }
  if (!isNew) {
    // The same page under another address, which is the one that would be loaded again.
    const last = lastTyped.get()
    if (last) lastTyped.set(pathname + search, last.at)
    return
  }
  opening++
  resumed = false
  forgetAll()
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
  /** Forgets what is kept, once it has been saved. */
  clear(): void
  /** The saves that may have worked, as whoever saves names them. */
  tries(): string[]
  setTries(tries: string[]): void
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
  const [tries] = useState(() => ({ current: (find(triesKey(key)) ?? []) as string[] }))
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
      clear() {
        if (!isCurrent()) return
        forget(key)
        forget(triesKey(key))
      },
      tries: () => tries.current,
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
