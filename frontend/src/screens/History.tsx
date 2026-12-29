import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router'

import { ChevronDown } from '../components/Chevron'
import { EditHeader } from '../components/FormHeader'
import { Heading } from '../components/Heading'
import { HistoryDay, PaperworkLink } from '../components/HistoryDay'
import { LoadError } from '../components/LoadError'
import { StatusMark } from '../components/StatusMark'
import { longDay, nearDay, shortDay } from '../dates'
import {
  eventsByYear,
  historyByItem,
  historyByYear,
  type HistoryYear,
  isRepeating,
  totalText,
} from '../history'
import type { CareEvent, CareItem, Pet, Today, Visit } from '../types'
import { together, useLoad } from '../useLoad'
import { capital, count, proofText, repeatText, who } from '../words'
import { SeePets } from './Missing'

const SORTS = ['all', 'vaccines', 'meds', 'visits'] as const
type Sort = (typeof SORTS)[number]

/** How many records of a vaccine are shown at first. */
const LATEST = 3

/**
 * The link that was used last, to find the place in a long list again after coming back. The
 * browser can't, because the list isn't there yet when it tries.
 */
let used: string | null = null

/** Everything that was ever logged for a pet but its weights. It is built to hold many years. */
export function History() {
  const { id } = useParams()
  const pets = useLoad<Pet[]>('/pets')
  const pet = pets.data?.find((each) => String(each.id) === id)
  const ofPet = (path: string) => (pet ? `${path}?pet_id=${pet.id}` : null)
  const today = useLoad<Today>('/today')
  const items = useLoad<CareItem[]>(ofPet('/care-items'))
  const events = useLoad<CareEvent[]>(ofPet('/care-events'))
  const visits = useLoad<Visit[]>(ofPet('/visits'))
  const { isLoaded, error, reload } = together([pets, today, items, events, visits])

  if (!pets.data && !pets.error) return null
  if (pets.data && !pet) {
    return (
      <>
        <Heading title="That pet no longer exists" />
        <SeePets />
      </>
    )
  }
  return (
    <>
      <EditHeader
        title={pet ? `${pet.name}'s history` : 'History'}
        note={isLoaded ? totalText(events.data!, visits.data!) : undefined}
        backTo={pet ? `/pets/${pet.id}` : '/pets'}
        backLabel={`Back to ${pet?.name ?? 'the pets'}`}
      />
      {error && <LoadError error={error} reload={reload} />}
      {pet && isLoaded && (
        <Records
          color={pet.color}
          today={today.data!.today}
          items={items.data!}
          events={events.data!}
          visits={visits.data!}
        />
      )}
    </>
  )
}

/**
 * What is unfolded, kept with this step in the browser's history, so that it is the same after
 * opening a record and coming back. At first that is only the newest year.
 */
function useUnfolded(first: string) {
  const { pathname, search, state } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState<string[]>(
    () => (state as { open?: string[] } | null)?.open ?? [first],
  )
  // Up to date also between two quick taps, when the screen may not be.
  const now = useRef(open)
  return {
    open,
    /** For links to records, so that closing one leads back to all of this. */
    from: { closeTo: pathname + search, closeState: { open } },
    fold: (key: string) => ({
      isOpen: open.includes(key),
      turn() {
        const before = now.current
        now.current = before.includes(key) ? before.filter((each) => each !== key) : [...before, key]
        setOpen(now.current)
        navigate(pathname + search, { replace: true, state: { open: now.current } })
      },
    }),
  }
}

type Unfolded = ReturnType<typeof useUnfolded>

function Records({
  color,
  today,
  items,
  events,
  visits,
}: {
  color: string
  today: string
  items: CareItem[]
  events: CareEvent[]
  visits: Visit[]
}) {
  const [params, setParams] = useSearchParams()
  const { hash } = useLocation()
  const isBack = useNavigationType() === 'POP'
  const asked = params.get('show')
  const sort: Sort = SORTS.find((each) => each === asked) ?? 'all'
  const years = historyByYear(items, events, visits)
  const unfolded = useUnfolded(`year-${years[0]?.year}`)

  // Once, when the list has come.
  useEffect(() => {
    const link = used && document.querySelector(`.history a[href="${used}"]`)
    used = null
    if (link) link.scrollIntoView({ block: 'center' })
    else if (hash && !isBack) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [])

  if (years.length === 0) return <p className="muted">Nothing logged yet</p>
  return (
    <div
      className="history"
      data-color={color}
      onClickCapture={(event) => {
        used = (event.target as Element).closest('a')?.getAttribute('href') ?? null
      }}
    >
      <div className="segments" role="group" aria-label="What to show">
        {SORTS.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={sort === each}
            onClick={() =>
              setParams(each === 'all' ? {} : { show: each }, {
                replace: true,
                state: { open: unfolded.open },
              })
            }
          >
            {capital(each)}
          </button>
        ))}
      </div>
      {sort === 'all' && <Years years={years} unfolded={unfolded} />}
      {sort === 'vaccines' && <Vaccines {...{ items, events, today, unfolded }} />}
      {sort === 'meds' && <Meds {...{ items, events, today, unfolded }} />}
      {sort === 'visits' && <Visits visits={visits} unfolded={unfolded} />}
    </div>
  )
}

/** A row that opens what is under it. */
function Fold({
  of: { isOpen, turn },
  className,
  children,
}: {
  of: ReturnType<Unfolded['fold']>
  className: string
  children: ReactNode
}) {
  return (
    <button type="button" className={`fold ${className}`} aria-expanded={isOpen} onClick={turn}>
      {children}
      <ChevronDown />
    </button>
  )
}

function Years({ years, unfolded }: { years: HistoryYear[]; unfolded: Unfolded }) {
  return years.map(({ year, summary, rows }) => {
    const fold = unfolded.fold(`year-${year}`)
    return (
      <section key={year} className="history-year" aria-label={year}>
        <h2>
          <Fold of={fold} className="fold-year">
            <span>
              {year} <span className="muted">{summary}</span>
            </span>
          </Fold>
        </h2>
        {fold.isOpen &&
          rows.map((row) =>
            row.doses ? (
              <YearOfDoses key={`item-${row.item.id}`} {...{ year, ...row, unfolded }} />
            ) : (
              <HistoryDay
                key={row.day.day}
                day={row.day}
                written={shortDay(row.day.day)}
                state={unfolded.from}
              />
            ),
          )}
      </section>
    )
  })
}

/** The doses of a repeating med in one year, as one row until it is opened. */
function YearOfDoses({
  year,
  item,
  doses,
  unfolded,
}: {
  year: string
  item: CareItem
  doses: CareEvent[]
  unfolded: Unfolded
}) {
  const fold = unfolded.fold(`${year}-${item.id}`)
  return (
    <div className="history-doses">
      <h3>
        <Fold of={fold} className="fold-doses">
          <span className="fold-count">{count(doses.length, 'dose')}</span>{' '}
          <span className="fold-words">
            <strong>{item.name}</strong> <span className="muted">Last one {shortDay(doses[0].given_on)}</span>
          </span>
        </Fold>
      </h3>
      {fold.isOpen && <Given item={item} events={doses} written={shortDay} state={unfolded.from} />}
    </div>
  )
}

/** Each time an item was given. */
function Given({
  item,
  events,
  written,
  state,
}: {
  item: CareItem
  events: CareEvent[]
  written(day: string): string
  state: unknown
}) {
  return (
    <ul className="given">
      {events.map((event) => {
        const day = written(event.given_on)
        return (
          <li key={event.id}>
            <Link to={`/events/${event.id}`} state={state} className="row-link">
              <strong>
                <span className="visually-hidden">{item.name}, </span>
                {day}
              </strong>{' '}
              <span className="muted">
                {capital([event.clinic, `added by ${who(event.created_by)}`].filter(Boolean).join(', '))}
              </span>
            </Link>
            {event.document_id !== null && (
              <PaperworkLink
                id={event.document_id}
                label={`Paperwork for ${item.name}, ${day}`}
                state={state}
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}

type OfItems = { items: CareItem[]; events: CareEvent[]; today: string; unfolded: Unfolded }

/** By vaccine, to answer when the last one was. */
function Vaccines({ items, events, today, unfolded }: OfItems) {
  const found = historyByItem(items, events, 'shot')
  if (found.length === 0) return <p className="muted">No vaccines logged yet</p>
  return found.map(({ item, events: given }) => {
    const fold = unfolded.fold(`more-${item.id}`)
    const more = given.length - LATEST
    const { status } = item
    const isWrong = item.active && (status === 'overdue' || status === 'date_needed')
    return (
      <Item key={item.id} item={item}>
        <p className={isWrong ? `status-words ${status}` : 'muted'}>
          {isWrong && <StatusMark status={status} size={16} />}
          {item.active
            ? proofText({ ...item, events: item.latest_events }, today)
            : 'Not tracked'}
        </p>
        <Given
          item={item}
          events={fold.isOpen ? given : given.slice(0, LATEST)}
          written={longDay}
          state={unfolded.from}
        />
        {more > 0 && (
          <button type="button" className="button quiet" aria-expanded={fold.isOpen} onClick={fold.turn}>
            {fold.isOpen ? 'Show fewer' : `Show ${more} more`}
            <span className="visually-hidden"> of {item.name}</span>
          </button>
        )}
      </Item>
    )
  })
}

function Item({ item, children }: { item: CareItem; children: ReactNode }) {
  const id = useId()
  return (
    <section id={`item-${item.id}`} className="history-item" aria-labelledby={id}>
      <h2 id={id}>{item.name}</h2>
      {children}
    </section>
  )
}

/** By med. One that repeats has a row for each year, which opens to its doses. */
function Meds({ items, events, today, unfolded }: OfItems) {
  const found = historyByItem(items, events, 'med')
  if (found.length === 0) return <p className="muted">No meds logged yet</p>
  return found.map(({ item, events: given }) => {
    const { repeat_every: every, repeat_unit: unit } = item
    const about = [
      !item.active && 'not tracked',
      every && unit && lowerFirst(repeatText(every, unit)),
      isRepeating(item) && `${count(given.length, 'dose')}, last one ${nearDay(given[0].given_on, today)}`,
    ]
    const words = capital(about.filter(Boolean).join(', '))
    return (
      <Item key={item.id} item={item}>
        {words && <p className="muted">{words}</p>}
        {isRepeating(item) ? (
          <YearsOfDoses item={item} events={given} unfolded={unfolded} />
        ) : (
          <Given item={item} events={given} written={longDay} state={unfolded.from} />
        )}
      </Item>
    )
  })
}

const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'))

function YearsOfDoses({
  item,
  events,
  unfolded,
}: {
  item: CareItem
  events: CareEvent[]
  unfolded: Unfolded
}) {
  const isMonthly = item.repeat_every === 1 && item.repeat_unit === 'month'
  return (
    <>
      <ul className={isMonthly ? 'dose-years monthly' : 'dose-years'}>
        {eventsByYear(events).map(({ year, events: doses }) => {
          const fold = unfolded.fold(`med-${item.id}-${year}`)
          const given = new Set(doses.map((each) => each.given_on.slice(5, 7)))
          const number = count(doses.length, 'dose')
          return (
            <li key={year}>
              <Fold of={fold} className="fold-dose-year">
                <strong>{year}</strong>{' '}
                {isMonthly && (
                  <span className="months" aria-hidden="true">
                    {MONTHS.map((month) => (
                      <span key={month} className={given.has(month) ? 'given-then' : undefined} />
                    ))}
                  </span>
                )}
                <span className="muted">{number}</span>
              </Fold>
              {fold.isOpen && <Given item={item} events={doses} written={shortDay} state={unfolded.from} />}
            </li>
          )
        })}
      </ul>
      {isMonthly && (
        <p className="month-ends" aria-hidden="true">
          <span>Jan</span>
          <span>Dec</span>
        </p>
      )}
    </>
  )
}

function Visits({ visits, unfolded }: { visits: Visit[]; unfolded: Unfolded }) {
  if (visits.length === 0) return <p className="muted">No visits logged yet</p>
  return (
    <ul className="given history-visits">
      {visits.map((visit) => {
        const title = visit.reason || 'Visit'
        const day = longDay(visit.visited_on)
        return (
          <li key={visit.id}>
            <Link to={`/visits/${visit.id}`} state={unfolded.from} className="row-link">
              <strong>{title}</strong>{' '}
              <span className="muted">{[day, visit.clinic].filter(Boolean).join(', ')}</span>
            </Link>
            {visit.document_id !== null && (
              <PaperworkLink
                id={visit.document_id}
                label={`Paperwork for ${title}, ${day}`}
                state={unfolded.from}
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)
