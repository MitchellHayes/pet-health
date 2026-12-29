import { addDays, daysBetween, monthOf } from './dates'
import type { CareItem } from './types'

/** Where things go on a vaccine's bar, in percent from the left. */
export type Coverage =
  /** From the day it was given to the due date on record. */
  | { shape: 'bar'; from: number; to: number; isLate: boolean }
  /** Given, with no due date: only the day it was given. */
  | { shape: 'given'; at: number }
  /** Never given: only the due date. */
  | { shape: 'due'; at: number }
  | { shape: 'none' }

export type Scale = {
  bars: Coverage[]
  today: number
  /** The months at both ends, or null for one that would run into the word "Today". */
  first: string | null
  last: string | null
}

/** How much of the scale is left free outside the first and last date. */
const MARGIN = 0.02
/** How close to today, in percent, there is no room for the month at that end. */
const ROOM = 28

/**
 * Puts vaccines on one scale, in the order given. It only ever uses dates that are on record: a
 * due date that is missing is never worked out.
 */
export function coverage(
  items: Pick<CareItem, 'next_due' | 'latest_events'>[],
  today: string,
): Scale {
  const spans = items.map(({ next_due: due, latest_events: events }) => ({
    given: events.at(-1)?.given_on ?? null,
    due,
  }))
  const days = [today, ...spans.flatMap(({ given, due }) => [given, due])]
    .filter((day) => day !== null)
    .sort()
  const oldest = days[0]
  const margin = Math.max(1, Math.ceil(daysBetween(oldest, days[days.length - 1]) * MARGIN))
  const start = addDays(oldest, -margin)
  const end = addDays(days[days.length - 1], margin)
  const at = (day: string) => (daysBetween(start, day) / daysBetween(start, end)) * 100

  const now = at(today)
  return {
    bars: spans.map(({ given, due }) => {
      if (given && due) return { shape: 'bar', from: at(given), to: at(due), isLate: due < today }
      if (given) return { shape: 'given', at: at(given) }
      if (due) return { shape: 'due', at: at(due) }
      return { shape: 'none' }
    }),
    today: now,
    first: now < ROOM ? null : monthOf(start),
    last: now > 100 - ROOM ? null : monthOf(end),
  }
}
