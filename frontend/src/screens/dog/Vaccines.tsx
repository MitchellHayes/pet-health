import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { CoverageBar, CoverageMonths } from '../../components/CoverageBar'
import { StatusMark } from '../../components/StatusMark'
import { coverage } from '../../coverage'
import { dueDateLink } from '../../forms/dueDate'
import type { CareItem } from '../../types'
import { vaccineText } from '../../words'

/** The vaccines that are tracked, with how long each one counts. Whatever is overdue comes first. */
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
  const isLate = (item: CareItem) => item.status === 'overdue'
  const shown = items
    .filter((item) => item.active && item.kind === 'shot')
    .sort((a, b) => Number(isLate(b)) - Number(isLate(a)))
  const scale = coverage(shown, today)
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
            {shown.map((item, index) => (
              <li key={item.id}>
                <Vaccine item={item} today={today}>
                  <CoverageBar bar={scale.bars[index]} today={scale.today} />
                </Vaccine>
              </li>
            ))}
          </ul>
          <CoverageMonths scale={scale} />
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

/** Opens the form to log it, or the place for its due date if that is what is missing. */
function Vaccine({
  item,
  today,
  children,
}: {
  item: CareItem
  today: string
  children: ReactNode
}) {
  const needsDate = item.status === 'date_needed'
  const given = item.latest_events.length > 0
  const words = vaccineText(item, today)
  const target = needsDate
    ? dueDateLink(item.id, item.latest_events.at(-1)?.id ?? null)
    : { to: `/add?type=shot&dog=${item.dog_id}&item=${item.id}` }
  // For the others the bar is the mark.
  const hasMark = item.status === 'overdue' || needsDate || (item.status === 'due_soon' && given)
  return (
    <Link {...target} className="vaccine">
      <span className="vaccine-words">
        <strong>{item.name}</strong>{' '}
        <span className={hasMark ? `status-words ${item.status}` : 'status-words'}>
          {hasMark && <StatusMark status={item.status} size={16} />}
          {words}
        </span>
      </span>
      {children}
      <span className="visually-hidden">. {needsDate ? 'Add it' : 'Log it'}</span>
    </Link>
  )
}
