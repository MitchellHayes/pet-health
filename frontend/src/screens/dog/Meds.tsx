import { Link } from 'react-router'

import { StatusMark } from '../../components/StatusMark'
import { dueDateLink } from '../../forms/dueDate'
import type { CareItem } from '../../types'
import { capital, medText, repeatText } from '../../words'

/** The meds that are tracked, with when each one is due. Whatever is overdue comes first. */
export function Meds({ items, today }: { items: CareItem[]; today: string }) {
  const isLate = (item: CareItem) => item.status === 'overdue'
  const shown = items
    .filter((item) => item.active && item.kind === 'med')
    .sort((a, b) => Number(isLate(b)) - Number(isLate(a)))
  return (
    <section aria-labelledby="med">
      <h2 id="med">Meds</h2>
      {shown.length === 0 && <p className="muted">No meds yet</p>}
      {shown.length > 0 && (
        <ul className="meds">
          {shown.map((item) => (
            <li key={item.id} className="entry">
              <Med item={item} today={today} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Med({ item, today }: { item: CareItem; today: string }) {
  const every = item.repeat_every && item.repeat_unit && repeatText(item.repeat_every, item.repeat_unit)
  const when = medText(item, today)
  const needsDate = item.status === 'date_needed'
  return (
    <div className="entry-words">
      <strong>{item.name}</strong>{' '}
      <span className={`status-words ${item.status}`}>
        {(needsDate || item.status === 'overdue') && <StatusMark status={item.status} size={16} />}
        {every && (needsDate ? every : `${every}, ${when}`)}
        {!every && !needsDate && capital(when)}
      </span>
      {needsDate && (
        <Link
          {...dueDateLink(item.id, item.latest_events.at(-1)?.id ?? null)}
          className="date-link"
          aria-label={`Date needed, add it for ${item.name}`}
        >
          Date needed
        </Link>
      )}
    </div>
  )
}
