import { apiFetch, send } from './api'
import type { CareEvent, Entry, Today } from './types'

export type Given = {
  result: 'logged' | 'changed' | 'partial' | 'failed'
  /** What was saved, which is what Undo deletes. */
  events: CareEvent[]
  /** The dogs whose dose was not confirmed as saved. */
  failed: string[]
  /** The first thing that went wrong. */
  error?: Error
}

/**
 * Logs today's dose of a repeating med, for each dog in the entry. It asks the server again
 * first, so that nothing is logged twice if the screen is out of date.
 */
export async function markGiven(entry: Entry): Promise<Given> {
  let now: Today
  try {
    now = await apiFetch<Today>('/today')
  } catch (error) {
    const failed = entry.items.map((item) => item.dog_name)
    return { result: 'failed', events: [], failed, error: error as Error }
  }

  const fresh = [...now.overdue, ...now.needs_date, ...now.upcoming].find((other) =>
    isSame(other, entry),
  )
  if (!fresh) return { result: 'changed', events: [], failed: [] }

  const events: CareEvent[] = []
  const failed: string[] = []
  let error: Error | undefined
  for (const item of fresh.items) {
    try {
      events.push(
        await send<CareEvent>('POST', '/care-events', {
          care_item_id: item.id,
          given_on: now.today,
          next_due_as_printed: item.suggested_next_due,
        }),
      )
    } catch (problem) {
      failed.push(item.dog_name)
      error ??= problem as Error
    }
  }
  if (failed.length === 0) return { result: 'logged', events, failed }
  return { result: events.length > 0 ? 'partial' : 'failed', events, failed, error }
}

/** Whether a fresh entry is the one on screen, still waiting and still a repeating med. */
function isSame(fresh: Entry, shown: Entry): boolean {
  const ids = new Set(shown.items.map((item) => item.id))
  return (
    fresh.name === shown.name &&
    fresh.due === shown.due &&
    fresh.items.length === ids.size &&
    fresh.items.every((item) => ids.has(item.id) && item.suggested_next_due !== null)
  )
}
