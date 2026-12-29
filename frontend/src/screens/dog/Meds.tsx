import { Link } from 'react-router'

import { MarkButton } from '../../components/MarkButton'
import { StatusMark } from '../../components/StatusMark'
import { dosesPath } from '../../paths'
import { dueDateLink } from '../../forms/dueDate'
import type { CareItem, Entry, Today } from '../../types'
import { canMark, type Marking, useMarkGiven } from '../../useMarkGiven'
import { capital, medText, repeatText } from '../../words'

/** The meds that are tracked, with when each one is due. Whatever is overdue comes first. */
export function Meds({ items, today }: { items: CareItem[]; today: Today }) {
  const marking = useMarkGiven({ isPart: true })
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
              <Med item={item} today={today} marking={marking} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** What Today lists for this item, without the other dogs that share it. */
function entryOf(item: CareItem, { overdue, needs_date, upcoming }: Today): Entry | undefined {
  const entry = [...overdue, ...needs_date, ...upcoming].find((each) =>
    each.items.some(({ id }) => id === item.id),
  )
  return entry && { ...entry, items: entry.items.filter(({ id }) => id === item.id) }
}

function Med({ item, today, marking }: { item: CareItem; today: Today; marking: Marking }) {
  // One that isn't due for a while isn't listed there, so it has no button here either.
  const entry = entryOf(item, today)
  const isGiven = item.latest_events.some((event) => event.given_on === today.today)
  const every = item.repeat_every && item.repeat_unit && repeatText(item.repeat_every, item.repeat_unit)
  const when = medText(item, today.today)
  const needsDate = item.status === 'date_needed'
  const hasDoses = item.latest_events.length > 0
  const name = <strong>{item.name}</strong>
  const seeDoses = <span className="visually-hidden">, see its doses</span>
  const status = (
    <span className={`status-words ${item.status}`}>
      {(needsDate || item.status === 'overdue') && <StatusMark status={item.status} size={16} />}
      {every && (needsDate ? every : `${every}, ${when}`)}
      {!every && !needsDate && capital(when)}
    </span>
  )
  return (
    <>
      {hasDoses && !needsDate ? (
        <Link to={dosesPath(item)} className="entry-words med-link">
          {name} {status}
          {seeDoses}
        </Link>
      ) : (
        <div className="entry-words">
          {hasDoses ? (
            <Link to={dosesPath(item)} className="med-link">
              {name}
              {seeDoses}
            </Link>
          ) : (
            name
          )}{' '}
          {status}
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
      )}
      {isGiven && (
        <p className="given-today">
          <StatusMark status="current" size={16} />
          Given today
        </p>
      )}
      {!isGiven && entry && canMark(entry) && (
        <div className="entry-actions">
          <MarkButton
            entry={entry}
            dogs={today.dogs.length}
            marking={marking}
            className="button secondary"
          />
        </div>
      )}
    </>
  )
}
