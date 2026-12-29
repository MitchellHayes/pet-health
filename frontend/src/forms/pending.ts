import { useEffect } from 'react'

import { makeStore } from '../store'

/** Whether the Add screen is saving, for the tab bar, which is outside it. */
const pending = makeStore(false)

export const usePending = pending.use

/** Says that something is being saved, until it ends or the screen goes. */
export function useSetPending(saving: boolean): void {
  useEffect(() => {
    if (!saving) return
    pending.set(true)
    return () => pending.set(false)
  }, [saving])
}
