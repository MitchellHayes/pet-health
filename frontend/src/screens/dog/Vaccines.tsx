import { Link } from 'react-router'

import { StatusMark } from '../../components/StatusMark'
import { dueDateLink } from '../../forms/dueDate'
import { openedFrom } from '../../forms/openedFrom'
import type { CareItem } from '../../types'
import { vaccineText, yearLeft } from '../../words'

/** The vaccines that are tracked, with how long each one still counts. */
export function Vaccines({
  dogId,
  current,
  items,
  today,
}: {
  dogId: number
  /** How many are current, as the server counts them. */
  current?: string
  items: CareItem[]
  today: string
}) {
  const shown = items
    .filter((item) => item.active && item.kind === 'shot')
    .sort(byUrgency)
  return (
    <section aria-labelledby="shot">
      <div className="section-title">
        <h2 id="shot">Vaccines</h2>
        {shown.length > 0 && current && <p>{current}</p>}
      </div>
      {shown.length === 0 && <p className="muted">No vaccines yet</p>}
      {shown.length > 0 && (
        <>
          <ul className="vaccines">
            {shown.map((item) => (
              <li key={item.id}>
                <Vaccine item={item} today={today} />
              </li>
            ))}
          </ul>
          <p className="time-scale" aria-hidden="true">
            <span>Today</span>
            <span>1 year or more</span>
          </p>
        </>
      )}
      <Link to={`/proof/${dogId}`} className="proof-link">
        <strong>Vaccine proof</strong> <span className="muted">Opens offline</span>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 5 L16 12 L9 19" />
        </svg>
      </Link>
    </section>
  )
}

/** Late ones first, then those without a date, then whatever runs out soonest. */
function byUrgency(a: CareItem, b: CareItem): number {
  const place = ({ status, next_due }: CareItem) =>
    status === 'overdue' ? 0 : status === 'date_needed' || next_due === null ? 1 : 2
  return place(a) - place(b) || (a.next_due ?? '').localeCompare(b.next_due ?? '')
}

/** Opens the form to log it, or the place for its due date if that is what is missing. */
function Vaccine({ item, today }: { item: CareItem; today: string }) {
  const needsDate = item.status === 'date_needed'
  const { words, until } = vaccineText(item, today)
  const target = needsDate
    ? dueDateLink(item.id, item.latest_events.at(-1)?.id ?? null)
    : {
        to: `/add?type=shot&dog=${item.dog_id}&item=${item.id}`,
        state: openedFrom(item.dog_id),
      }
  // With no record it isn't current or soon to expire, whenever it is due.
  const hasRecord = item.latest_events.length > 0
  const status = hasRecord || needsDate || item.status === 'overdue' ? item.status : 'not_given'
  const left = hasRecord ? yearLeft(item.next_due, today) : null
  return (
    <Link {...target} className="vaccine">
      <strong>{item.name}</strong>{' '}
      <span className="vaccine-words">
        <span className={`status-words ${status}`}>
          {/* For the current ones the bar is the mark. */}
          {status !== 'current' && <StatusMark status={status} size={16} />}
          {words}
        </span>
        {until && ' '}
        {until && <span className="muted">{until}</span>}
      </span>
      {/* Decoration: the words say the same. */}
      <span className="time-left" aria-hidden="true">
        {left !== null && <span style={{ width: `${left * 100}%` }} />}
      </span>
      <span className="visually-hidden">. {needsDate ? 'Add it' : 'Log it'}</span>
    </Link>
  )
}
