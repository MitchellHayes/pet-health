import { useSyncExternalStore } from 'react'

/** A value kept outside every screen, because it is about something that can outlast them. */
export function makeStore<T>(initial: T) {
  let value = initial
  const watchers = new Set<() => void>()
  const get = () => value
  const watch = (watcher: () => void) => {
    watchers.add(watcher)
    return () => void watchers.delete(watcher)
  }
  return {
    get,
    watch,
    set(next: T) {
      value = next
      watchers.forEach((watcher) => watcher())
    },
    /** The value, for a component that has to follow it. */
    use: () => useSyncExternalStore(watch, get),
  }
}
