import type { ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'

import { DogFace } from '../components/DogFace'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { StatusMark } from '../components/StatusMark'
import { WeightChart } from '../components/WeightChart'
import { age, longDay } from '../dates'
import { dueDateLink } from '../forms/dueDate'
import type { CareEvent, CareItem, Dog as DogRecord, Today, Visit, Weight } from '../types'
import { useLoad } from '../useLoad'
import { repeatText, statusText, who } from '../words'
import { change } from '../weights'
import { SeeDogs } from './Missing'

/** `/dogs` has no screen of its own. */
export function FirstDog() {
  const { data, error, reload } = useLoad<DogRecord[]>('/dogs')
  if (data?.[0]) return <Navigate to={`/dogs/${data[0].id}`} replace />
  if (!error) return null
  return (
    <>
      <Heading title="Dogs" />
      <LoadError error={error} reload={reload} />
    </>
  )
}

/** A dog's profile: its weight, its shots and meds, and everything that was logged. */
export function Dog() {
  const { id } = useParams()
  const dogs = useLoad<DogRecord[]>('/dogs')
  const dog = dogs.data?.find((each) => String(each.id) === id)
  const ofDog = (path: string) => (dog ? `${path}?dog_id=${dog.id}` : null)
  const today = useLoad<Today>('/today')
  const items = useLoad<CareItem[]>(ofDog('/care-items'))
  const events = useLoad<CareEvent[]>(ofDog('/care-events'))
  const visits = useLoad<Visit[]>(ofDog('/visits'))
  const weights = useLoad<Weight[]>(ofDog('/weights'))
  const all = [dogs, today, items, events, visits, weights]
  const error = all.find((each) => each.error)?.error

  async function reload() {
    const answers = await Promise.all(all.filter((each) => each.error).map((each) => each.reload()))
    return answers.includes(undefined) ? undefined : answers
  }

  if (!dogs.data && !dogs.error) return null
  if (dogs.data && !dog) {
    return (
      <>
        <Heading title="That dog no longer exists" />
        <SeeDogs />
      </>
    )
  }

  const born = dog && today.data && age(dog.birth_date, dog.birth_date_is_estimate, today.data.today)
  // All or nothing, because a list with something missing would look complete.
  const isLoaded = today.data && items.data && events.data && visits.data && weights.data

  return (
    <>
      <header className="dog-header" data-dog={dog?.name}>
        <div className="dog-header-links">
          <Link to="/" className="back" aria-label="Back to Today">
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M15 5 L8 12 L15 19" />
            </svg>
          </Link>
          {dog && (
            <Link to={`/add?dog=${dog.id}`} className="pill">
              Add record
            </Link>
          )}
        </div>
        <div className="dog-header-name">
          {dog && <DogFace name={dog.name} size={104} />}
          <div>
            <Heading title={dog?.name ?? 'Dogs'} />
            {dog && (
              <p>
                {dog.breed}, {dog.sex}
              </p>
            )}
            {born && <p>{born}</p>}
          </div>
        </div>
        {dogs.data && dogs.data.length > 1 && (
          <nav aria-label="Choose a dog" className="dog-switch">
            {dogs.data.map((each) => (
              <Link
                key={each.id}
                to={`/dogs/${each.id}`}
                className="pill"
                aria-current={each === dog ? 'page' : undefined}
              >
                {each.name}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <div className="profile">
        {error && <LoadError error={error} reload={reload} />}
        {dog && isLoaded && (
          <>
            <WeightCard key={dog.id} name={dog.name} weights={weights.data!} />
            <Items title="Vaccines" kind="shot" items={items.data!} today={today.data!.today} />
            <Items title="Meds" kind="med" items={items.data!} today={today.data!.today} />
            <History items={items.data!} events={events.data!} visits={visits.data!} />
          </>
        )}
      </div>
    </>
  )
}

function WeightCard({ name, weights }: { name: string; weights: Weight[] }) {
  const latest = weights[0]
  return (
    <section className="card weight-card" aria-labelledby="weight">
      <div className="weight-now">
        <div>
          <h2 id="weight">Weight</h2>
          {latest && (
            <p className="weight-latest">
              {latest.weight_lb} <span>lb</span>
            </p>
          )}
        </div>
        <p className="weight-change">{change(weights)}</p>
      </div>
      {!latest && <p className="muted">No weights yet</p>}
      <WeightChart name={name} weights={weights} />
      {latest && (
        <details>
          <summary>All weights</summary>
          <ul className="rows">
            {weights.map((weight) => (
              <Row key={weight.id} to={`/weights/${weight.id}`} title={`${weight.weight_lb} lb`}>
                {longDay(weight.weighed_on)}
              </Row>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

/** The items that are tracked, with where each one stands. Whatever is overdue comes first. */
function Items({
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

/** Every event and visit, newest day first. Items that are no longer tracked keep theirs. */
function History({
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
                <Row key={`event-${event.id}`} to={`/events/${event.id}`} title={nameOf(event)}>
                  Added by {who(event.created_by)}
                </Row>
              ))}
            {visits
              .filter((visit) => visit.visited_on === day)
              .map((visit) => (
                <Row key={`visit-${visit.id}`} to={`/visits/${visit.id}`} title="Visit">
                  {[visit.reason, visit.clinic].filter(Boolean).join(', ')}
                </Row>
              ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/** A row that opens the record's own screen. */
function Row({ to, title, children }: { to: string; title: string; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className="row-link">
        <strong>{title}</strong>
        {children && <span className="muted">{children}</span>}
      </Link>
    </li>
  )
}
