import { addDays, daysBetween, monthDay, shortDay } from '../dates'
import type { Entry } from '../types'
import { join } from '../words'

/** As far ahead as the server says that something is due soon. */
const DAYS = 30
const WIDTH = 350
/** From the first day's line to the last one's. */
const SPAN = WIDTH - 1
/** Between two dots on one day, and the least there is from a dot's middle to the ruler's end. */
const APART = 13
const EDGE = 7

/** The next 30 days: a line for each, and a dot for each dog that has something due. */
export function Ruler({ today, entries }: { today: string; entries: Entry[] }) {
  const byDay = new Map<string, Map<number, string>>()
  for (const { due, items } of entries) {
    if (due === null) continue
    const dogs = byDay.get(due) ?? new Map<number, string>()
    for (const item of items) dogs.set(item.dog_id, item.dog_name)
    byDay.set(due, dogs)
  }
  const days = [...byDay.keys()].sort()
  if (days.length === 0) return null

  // The month is said again only when it changes: `January 1, 11 and 18`.
  const written = days.map((day, index) =>
    index > 0 && day.slice(0, 7) === days[index - 1].slice(0, 7)
      ? String(Number(day.slice(8)))
      : monthDay(day),
  )

  return (
    <div className="ruler">
      <svg
        viewBox={`0 0 ${WIDTH} 22`}
        role="img"
        aria-label={`Due dates across the next ${DAYS} days: ${join(written)}`}
      >
        <path className="ticks" d={`M0.5 11 H${WIDTH}`} strokeDasharray={`1 ${SPAN / DAYS - 1}`} />
        <path className="now" d="M1.25 2 V20" />
        {days.flatMap((day) => {
          const dogs = [...byDay.get(day)!].sort(([a], [b]) => a - b)
          const wide = (dogs.length - 1) * APART
          const middle = 0.5 + (daysBetween(today, day) / DAYS) * SPAN
          // Side by side around their day, but inside the ruler at both ends.
          const first = Math.max(EDGE, Math.min(WIDTH - EDGE - wide, middle - wide / 2))
          return dogs.map(([id, name], index) => (
            <circle key={`${day}-${id}`} data-dog={name} cx={first + index * APART} cy="11" r="6" />
          ))
        })}
      </svg>
      <p aria-hidden="true">
        <span>Today</span>
        <span>{shortDay(addDays(today, DAYS))}</span>
      </p>
    </div>
  )
}
