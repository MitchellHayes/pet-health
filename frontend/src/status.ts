import { daysBetween } from './dates'
import type { Status } from './types'

const DUE_SOON_DAYS = 30

/**
 * Where a vaccine stands on a day. The server's `status_of` says the same, and both are tested
 * with `shared/status-cases.json`. It is worked out here as well because a copy saved on the
 * phone can be weeks old, and must not call an expired vaccine current.
 */
export function statusOn(nextDue: string | null, everGiven: boolean, today: string): Status {
  if (nextDue === null) return 'date_needed'
  const days = daysBetween(today, nextDue)
  if (days < 0) return 'overdue'
  if (days <= DUE_SOON_DAYS) return 'due_soon'
  return everGiven ? 'current' : 'not_given'
}

/** The date in a time zone, written YYYY-MM-DD, wherever the phone itself is. */
export function todayIn(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) => parts.find((each) => each.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}
