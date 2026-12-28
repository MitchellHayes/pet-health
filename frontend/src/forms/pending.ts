import { useEffect, useSyncExternalStore } from 'react'

/** Whether the Add screen is saving, for the tab bar, which is outside it. */
let pending = false
const watchers = new Set<() => void>()

function set(value: boolean) {
  pending = value
  watchers.forEach((watcher) => watcher())
}

function watch(watcher: () => void) {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}

export const usePending = () => useSyncExternalStore(watch, () => pending)

/** Says that something is being saved, until it ends or the screen goes. */
export function useSetPending(saving: boolean): void {
  useEffect(() => {
    if (!saving) return
    set(true)
    return () => set(false)
  }, [saving])
}
