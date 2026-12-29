import { Link } from 'react-router'

import { HistoryDay } from '../../components/HistoryDay'
import { longDay, shortDay } from '../../dates'
import { recentDays } from '../../history'
import { historyPath } from '../../paths'
import type { CareEvent, CareItem, Visit } from '../../types'
import { count } from '../../words'

/** How many days are shown here. The rest is on a screen of its own. */
const DAYS = 3

/**
 * The latest days on which something was logged. Doses of a med that repeats are left out, because
 * after a few months they would be all there is. Items that are no longer tracked keep theirs.
 */
export function RecentHistory({
  petId,
  items,
  events,
  visits,
  today,
}: {
  petId: number
  items: CareItem[]
  events: CareEvent[]
  visits: Visit[]
  today: string
}) {
  const days = recentDays(items, events, visits, DAYS)
  const total = events.length + visits.length
  const shown = days.reduce((sum, { records }) => sum + records.length, 0)
  return (
    <section aria-labelledby="history">
      <h2 id="history">History</h2>
      {total === 0 && <p className="muted">Nothing logged yet</p>}
      {days.map((day) => (
        <HistoryDay
          key={day.day}
          day={day}
          written={day.day.slice(0, 4) === today.slice(0, 4) ? shortDay(day.day) : longDay(day.day)}
        />
      ))}
      {total > shown && (
        <Link to={historyPath(petId)} className="button secondary see-all">
          See all {count(total, 'record')}
        </Link>
      )}
    </section>
  )
}
