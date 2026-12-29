import { useCallback, useEffect, useRef, useState } from 'react'

import { apiFetch } from './api'
import { useSession } from './session'

/** The `reload` of everything on the screen. */
const shown = new Set<() => Promise<unknown>>()

/**
 * Loads everything on the screen again. A save can end after its own screen has gone, and what
 * is shown by then may lack it. It never rejects, and ends when everything has loaded or failed.
 */
export function reloadShown(): Promise<unknown> {
  return Promise.all([...shown].map((reload) => reload()))
}

type Loaded<T> = { path: string | null; data?: T; error?: Error }

/**
 * What the API answers for `path`. It loads again when the page becomes visible, because the
 * other person may have changed something. After a failed reload, `data` is the last answer.
 * An expired session opens the notice by itself. With no path there is nothing to load.
 */
export function useLoad<T>(path: string | null): {
  data?: T
  error?: Error
  /** Loads again. It never rejects: a failure, or being overtaken, gives undefined. */
  reload(): Promise<T | undefined>
} {
  const { check } = useSession()
  const [loaded, setLoaded] = useState<Loaded<T>>({ path })
  const latest = useRef(0)

  const reload = useCallback(async () => {
    const request = ++latest.current
    if (path === null) return undefined
    try {
      const data = await apiFetch<T>(path)
      if (request !== latest.current) return undefined
      setLoaded({ path, data })
      return data
    } catch (error) {
      if (request !== latest.current) return undefined
      check(error)
      setLoaded((before) => ({
        path,
        data: before.path === path ? before.data : undefined,
        error: error as Error,
      }))
      return undefined
    }
  }, [path, check])

  useEffect(() => {
    const reloadIfVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    void reload()
    shown.add(reload)
    document.addEventListener('visibilitychange', reloadIfVisible)
    return () => {
      shown.delete(reload)
      document.removeEventListener('visibilitychange', reloadIfVisible)
      // Whatever is still on its way is for a screen or path that has gone.
      latest.current++
    }
  }, [reload])

  // Right after `path` changes, what is loaded still belongs to the old one.
  const current = loaded.path === path ? loaded : undefined
  return { data: current?.data, error: current?.error, reload }
}
