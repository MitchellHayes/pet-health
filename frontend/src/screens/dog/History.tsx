import { Link } from 'react-router'

import { longDay, shortDay } from '../../dates'
import { historyByDay } from '../../history'
import type { CareEvent, CareItem, Visit } from '../../types'

/** Every event and visit by day, newest first. Items that are no longer tracked keep theirs. */
export function History({
  items,
  events,
  visits,
  today,
}: {
  items: CareItem[]
  events: CareEvent[]
  visits: Visit[]
  today: string
}) {
  const days = historyByDay(items, events, visits)
  const written = (day: string) => (day.slice(0, 4) === today.slice(0, 4) ? shortDay(day) : longDay(day))
  return (
    <section aria-labelledby="history">
      <h2 id="history">History</h2>
      {days.length === 0 && <p className="muted">Nothing logged yet</p>}
      {days.map(({ day, records, note, file }) => (
        <div key={day} className="history-day">
          <h3>{written(day)}</h3>
          <div>
            <ul>
              {records.map((record, index) => (
                <li key={record.to}>
                  <Link to={record.to} className="row-link">
                    <strong>{record.title}</strong>
                    {record.detail && <span className="muted">{record.detail}</span>}
                  </Link>
                  {/* One for the day is beside the first. */}
                  {record.file !== null && (file === null || index === 0) && (
                    <Paperwork
                      id={record.file}
                      label={
                        file !== null && records.length > 1
                          ? `Paperwork from ${written(day)}`
                          : `Paperwork for ${record.title}`
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
            {note && <p className="muted">{note}</p>}
          </div>
        </div>
      ))}
    </section>
  )
}

function Paperwork({ id, label }: { id: number; label: string }) {
  return (
    <Link to={`/documents/${id}`} className="icon-button" aria-label={label}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 3 H14 L19 8 V21 H6Z M14 3 V8 H19 M9.5 13 H15.5 M9.5 17 H13.5" />
      </svg>
    </Link>
  )
}
