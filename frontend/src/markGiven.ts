import { apiFetch, isConflict, mayHaveHappened, send, SessionExpiredError } from './api'
import type { CareEvent, Entry, Today } from './types'

export type Given = {
  /** `unsent` means that nothing was tried, so nothing can have been saved. */
  result: 'logged' | 'changed' | 'partial' | 'failed' | 'unsent'
  /** What was saved, which is what Undo deletes. */
  events: CareEvent[]
  /** The pets whose dose was not saved. */
  failed: string[]
  /** The pets whose dose may or may not have been saved. */
  unconfirmed: string[]
  /** The pets whose dose someone else logged in the same moment, so that it was not saved. */
  already: string[]
  /** What went wrong. An expired session is preferred, so that its notice opens. */
  error?: Error
}

/**
 * Logs today's dose of a repeating med, for each pet in the entry. It asks the server again
 * first, so that nothing is logged twice if the screen is out of date.
 *
 * With `isPart`, the entry may be only some of the pets that share the med, and the others are left
 * alone. Otherwise a pet more or less means that it has changed.
 */
export async function markGiven(entry: Entry, isPart = false): Promise<Given> {
  const events: CareEvent[] = []
  const failed: string[] = []
  const unconfirmed: string[] = []
  const already: string[] = []
  let error: Error | undefined
  const note = (problem: unknown) => {
    if (!error || problem instanceof SessionExpiredError) error = problem as Error
  }

  let now: Today
  try {
    now = await apiFetch<Today>('/today')
  } catch (problem) {
    failed.push(...entry.items.map((item) => item.pet_name))
    return { result: 'unsent', events, failed, unconfirmed, already, error: problem as Error }
  }

  const ids = new Set(entry.items.map((item) => item.id))
  const fresh = [...now.overdue, ...now.needs_date, ...now.upcoming]
    .map((other) =>
      isPart ? { ...other, items: other.items.filter((item) => ids.has(item.id)) } : other,
    )
    .find((other) => isSame(other, entry))
  if (!fresh) return { result: 'changed', events, failed, unconfirmed, already }

  for (const item of fresh.items) {
    try {
      events.push(
        await send<CareEvent>('POST', '/care-events', {
          care_item_id: item.id,
          given_on: now.today,
          next_due_as_printed: item.suggested_next_due,
          // `isSame` made sure of it. The server refuses if that has changed since.
          seen_ids: [],
        }),
      )
    } catch (problem) {
      if (isConflict(problem)) {
        already.push(item.pet_name)
        continue
      }
      note(problem)
      if (!mayHaveHappened(problem)) {
        failed.push(item.pet_name)
        continue
      }
      try {
        const found = await findSaved(item.id, now.today)
        if (found === 'none') failed.push(item.pet_name)
        else if (found === 'unsure') unconfirmed.push(item.pet_name)
        else events.push(found)
      } catch (lookupProblem) {
        note(lookupProblem)
        unconfirmed.push(item.pet_name)
      }
    }
  }
  if (events.length === fresh.items.length) {
    return { result: 'logged', events, failed, unconfirmed, already }
  }
  if (already.length === fresh.items.length) {
    return { result: 'changed', events, failed, unconfirmed, already }
  }
  const result = events.length > 0 ? 'partial' : 'failed'
  return { result, events, failed, unconfirmed, already, error }
}

/**
 * Looks for the event a lost post may have left. The item had none for `day` just before, so a
 * single one added by this user is it.
 */
async function findSaved(itemId: number, day: string): Promise<CareEvent | 'none' | 'unsure'> {
  const all = await apiFetch<CareEvent[]>(`/care-events?care_item_id=${itemId}`)
  const ofDay = all.filter((event) => event.given_on === day)
  if (ofDay.length === 0) return 'none'
  const { email } = await apiFetch<{ email: string }>('/me')
  return ofDay.length === 1 && ofDay[0].created_by === email ? ofDay[0] : 'unsure'
}

/** Whether a fresh entry is the one on screen, still waiting and still a repeating med. */
function isSame(fresh: Entry, shown: Entry): boolean {
  const ids = new Set(shown.items.map((item) => item.id))
  return (
    fresh.name === shown.name &&
    fresh.due === shown.due &&
    fresh.items.length === ids.size &&
    fresh.items.every(
      (item) => ids.has(item.id) && item.suggested_next_due !== null && !item.given_today,
    )
  )
}
