import { Link } from 'react-router'

import { StatusMark } from '../../components/StatusMark'
import { dueDateLink } from '../../forms/dueDate'
import type { CareItem } from '../../types'
import { repeatText, statusText } from '../../words'

/** The items that are tracked, with where each one stands. Whatever is overdue comes first. */
export function Items({
  title,
  kind,
  items,
  today,
}: {
  title: string
  kind: CareItem['kind']
  items: CareItem[]
  today: string
}) {
  const isLate = (item: CareItem) => item.status === 'overdue'
  const shown = items
    .filter((item) => item.active && item.kind === kind)
    .sort((a, b) => Number(isLate(b)) - Number(isLate(a)))
  return (
    <section className="card" aria-labelledby={kind}>
      <h2 id={kind}>{title}</h2>
      {shown.length === 0 && <p className="muted">No {title.toLowerCase()} yet</p>}
      {shown.length > 0 && (
        <ul className="rows">
          {shown.map((item) => (
            <li key={item.id} className="status-row">
              <StatusMark status={item.status} size={18} />
              <div className="name-and-status">
                <div>
                  <strong>{item.name}</strong>
                  {item.repeat_every && item.repeat_unit && (
                    <span className="muted">{repeatText(item.repeat_every, item.repeat_unit)}</span>
                  )}
                </div>
                {item.status === 'date_needed' ? (
                  <Link
                    {...dueDateLink(item.id, item.latest_events.at(-1)?.id ?? null)}
                    className="status-words date-link"
                    aria-label={`${statusText(item, today)}, add it for ${item.name}`}
                  >
                    {statusText(item, today)}
                  </Link>
                ) : (
                  <span className={`status-words ${item.status}`}>{statusText(item, today)}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
