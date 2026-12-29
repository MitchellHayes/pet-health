import { longDay } from '../../dates'
import type { CareEvent, CareItem, Visit } from '../../types'
import { who } from '../../words'
import { Row } from './Row'

/** Every event and visit, newest day first. Items that are no longer tracked keep theirs. */
export function History({
  items,
  events,
  visits,
}: {
  items: CareItem[]
  events: CareEvent[]
  visits: Visit[]
}) {
  const days = [
    ...new Set([...events.map((each) => each.given_on), ...visits.map((each) => each.visited_on)]),
  ]
    .sort()
    .reverse()
  // An item added while the screen was loading may be missing from the list.
  const nameOf = (event: CareEvent) =>
    items.find((item) => item.id === event.care_item_id)?.name ?? 'Vaccine or med'

  return (
    <section className="card" aria-labelledby="history">
      <h2 id="history">History</h2>
      {days.length === 0 && <p className="muted">Nothing logged yet</p>}
      {days.map((day) => (
        <div key={day} className="history-day">
          <h3>{longDay(day)}</h3>
          <ul className="rows">
            {events
              .filter((event) => event.given_on === day)
              .map((event) => (
                <Row
                  key={`event-${event.id}`}
                  to={`/events/${event.id}`}
                  title={nameOf(event)}
                  paperwork={event.document_id}
                >
                  Added by {who(event.created_by)}
                </Row>
              ))}
            {visits
              .filter((visit) => visit.visited_on === day)
              .map((visit) => (
                <Row
                  key={`visit-${visit.id}`}
                  to={`/visits/${visit.id}`}
                  title="Visit"
                  paperwork={visit.document_id}
                >
                  {[visit.reason, visit.clinic].filter(Boolean).join(', ')}
                </Row>
              ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
