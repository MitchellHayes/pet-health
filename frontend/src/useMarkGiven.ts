import type { MouseEvent } from 'react'

import { ApiError, apiFetch, mayHaveHappened, send } from './api'
import { focusHeading } from './components/Heading'
import { useMessage } from './components/Message'
import { shortDay } from './dates'
import { markGiven } from './markGiven'
import { useOnline } from './online'
import { useSession } from './session'
import { makeStore } from './store'
import type { CareEvent, CareItem, Entry, Species } from './types'
import { reloadShown } from './useLoad'
import { join } from './words'

/**
 * What is being saved: an entry, as `entryKey` names it, or `undo`. It is kept outside the
 * screen, because a save can outlast it. Whichever screen is shown then has to look busy
 * and stay unable to start another.
 */
const saving = makeStore<string | null>(null)

/**
 * Logs a repeating med as given today, says how it went, and offers Undo. With `isPart`, an entry
 * can leave out pets that share the med.
 */
export function useMarkGiven({ isPart = false } = {}) {
  const message = useMessage()
  const { check } = useSession()
  const busy = saving.use()
  const online = useOnline()

  /** `pets` are all there are, to tell "both dogs" from two out of three. */
  async function give(entry: Entry, pets: Counted[], event: MouseEvent<HTMLButtonElement>) {
    // The second click of a double tap, which may arrive after the first has been saved.
    if (event.detail > 1 || saving.get() !== null || !online) return
    const button = event.currentTarget
    saving.set(entryKey(entry))
    // An older Undo would be replaced by what comes of this.
    message.clear()
    try {
      const outcome = await markGiven(entry, isPart)
      // What the items are due now is for the server to say: it may not be the date just sent.
      const [items] = await Promise.all([
        outcome.result === 'logged'
          ? apiFetch<CareItem[]>('/care-items').catch(() => undefined)
          : undefined,
        reloadShown(),
      ])

      // The button may be about to go away, and focus with it.
      const focused = document.activeElement
      const isSame = outcome.result === 'failed' || outcome.result === 'unsent'
      if (!isSame && (focused === button || focused === document.body)) {
        focusHeading()
      }
      const saved = outcome.events.map((each) => petName(entry, each))
      const { failed, unconfirmed, already } = outcome
      const notSaved = failed.length > 0 ? ` Not saved for ${join(failed)}.` : ''
      const theirs = already.length > 0 ? ` It was already logged for ${join(already)}.` : ''
      const text = {
        logged: `${entry.name} logged for ${whom(entry, pets)}.${nextDue(entry, items)}`,
        changed: 'This has already been updated. Nothing was logged.',
        partial:
          unconfirmed.length > 0
            ? `Saved for ${join(saved)}, but couldn't confirm ${join(unconfirmed)}.${notSaved}${theirs} Check the list before trying again.`
            : failed.length > 0
              ? `Saved for ${join(saved)}, but not for ${join(failed)}.${theirs} Try again for ${join(failed)}.`
              : `Saved for ${join(saved)}.${theirs}`,
        failed: `Couldn't confirm it saved.${theirs} Check the list before trying again.`,
        unsent: 'Nothing was logged.',
      }[outcome.result]
      message.show(
        text,
        outcome.events.length > 0
          ? { label: 'Undo', run: () => void undo(entry, outcome.events, pets) }
          : undefined,
      )
      // Last, so that the notice takes focus.
      check(outcome.error)
    } finally {
      saving.set(null)
    }
  }

  /** Deletes what was just saved. Whatever can't be deleted is named, and can be tried again. */
  async function undo(entry: Entry, events: CareEvent[], pets: Counted[]) {
    saving.set('undo')
    try {
      const left: CareEvent[] = []
      let problem: unknown
      let unsure = false
      for (const each of events) {
        try {
          await send('DELETE', `/care-events/${each.id}`)
        } catch (error) {
          // Already gone, which is what was wanted.
          if (error instanceof ApiError && error.status === 404) continue
          left.push(each)
          problem ??= error
          unsure ||= mayHaveHappened(error)
        }
      }
      await reloadShown()

      const names = join(left.map((each) => petName(entry, each)))
      if (left.length === 0) {
        const ids = new Set(events.map((each) => each.care_item_id))
        const undone = { ...entry, items: entry.items.filter((item) => ids.has(item.id)) }
        message.show(`Undone: ${entry.name} for ${whom(undone, pets)}.`)
        return
      }
      message.show(
        unsure
          ? `Couldn't confirm the undo. ${entry.name} may still be logged for ${names}.`
          : `Couldn't undo it all. ${entry.name} is still logged for ${names}.`,
        { label: 'Undo', run: () => void undo(entry, left, pets) },
      )
      check(problem)
    } finally {
      saving.set(null)
    }
  }

  return { busy, online, give }
}

export type Marking = ReturnType<typeof useMarkGiven>

/** All of an entry's items agree. */
export function isGiven(entry: Entry): boolean {
  return entry.items.some((item) => item.given_today)
}

/** Only a med that repeats has a next date to suggest. */
export function repeats(entry: Entry): boolean {
  return entry.items.every((item) => item.suggested_next_due !== null)
}

/** Whether one tap can log it. A second dose today has to be logged on purpose. */
export function canMark(entry: Entry): boolean {
  return repeats(entry) && !isGiven(entry)
}

/** Changes when the entry's pets or date do. */
export function entryKey(entry: Entry): string {
  return `${entry.items.map((item) => item.id).join('-')}:${entry.due}`
}

/** What matters of a pet to know whether an entry is for all of its species. */
export type Counted = { species: Species }

/** `Takumi`, `both dogs`, `all 3 cats`, or the names when it is only some of them. */
export function whom(entry: Entry, pets: Counted[]): string {
  const count = entry.items.length
  const all = pets.filter(({ species }) => species === entry.species).length
  if (count > 1 && count === all) {
    return count === 2 ? `both ${entry.species}s` : `all ${count} ${entry.species}s`
  }
  return join(entry.items.map((item) => item.pet_name))
}

function petName(entry: Entry, event: CareEvent): string {
  return entry.items.find((item) => item.id === event.care_item_id)!.pet_name
}

/** When the items are due next, or nothing if the server couldn't be asked. */
function nextDue(entry: Entry, items: CareItem[] | undefined): string {
  if (!items) return ''
  const dues = entry.items.map((item) => ({
    name: item.pet_name,
    due: items.find((other) => other.id === item.id)?.next_due,
  }))
  if (dues.some(({ due }) => !due)) return ''
  if (dues.every(({ due }) => due === dues[0].due)) return ` Next due ${shortDay(dues[0].due!)}.`
  return ` Next due ${dues.map(({ name, due }) => `${shortDay(due!)} for ${name}`).join(', ')}.`
}
