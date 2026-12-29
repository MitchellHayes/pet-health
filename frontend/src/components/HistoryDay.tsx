import { Link } from 'react-router'

import type { HistoryDay as Day } from '../history'

/** What was logged on one day. Each record is a link of its own. */
export function HistoryDay({
  day: { records, note, file },
  written,
  state,
}: {
  day: Day
  /** The day in words. */
  written: string
  /** For the forms and files it leads to. */
  state?: unknown
}) {
  return (
    <div className="history-day">
      <h3>{written}</h3>
      <div>
        <ul>
          {records.map((record, index) => (
            <li key={record.to}>
              <Link to={record.to} state={state} className="row-link">
                <strong>{record.title}</strong>
                {record.detail && <span className="muted">{record.detail}</span>}
              </Link>
              {/* One for the day is beside the first. */}
              {record.file !== null && (file === null || index === 0) && (
                <PaperworkLink
                  id={record.file}
                  state={state}
                  label={
                    file !== null && records.length > 1
                      ? `Paperwork from ${written}`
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
  )
}

export function PaperworkLink({ id, label, state }: { id: number; label: string; state?: unknown }) {
  return (
    <Link to={`/documents/${id}`} state={state} className="icon-button" aria-label={label}>
      <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 3 H14 L19 8 V21 H6Z M14 3 V8 H19 M9.5 13 H15.5 M9.5 17 H13.5" />
      </svg>
    </Link>
  )
}
