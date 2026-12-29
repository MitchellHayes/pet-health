import { type MouseEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { ApiError, apiFetch, mayHaveHappened, send } from '../api'
import { DogFace } from '../components/DogFace'
import { focusHeading, Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { Ring } from '../components/Ring'
import { StatusMark } from '../components/StatusMark'
import { fullDay, longDay, shortDay } from '../dates'
import { dueDateLink } from '../forms/dueDate'
import { continueUnfinished, findUnfinished } from '../forms/useDraft'
import { markGiven } from '../markGiven'
import { useOnline } from '../online'
import { useSession } from '../session'
import { unfinished } from '../storage'
import { makeStore } from '../store'
import type { CareEvent, CareItem, Entry, Today as Answer } from '../types'
import { reloadShown, useLoad } from '../useLoad'
import { inDays } from '../words'

/**
 * What is being saved: an entry, as `entryKey` names it, or `undo`. It is kept outside the
 * screen, because a save can outlast it. Whichever Today screen is shown then has to look busy
 * and stay unable to start another.
 */
const saving = makeStore<string | null>(null)

export function Today() {
  const { data, error, reload } = useLoad<Answer>('/today')
  const message = useMessage()
  const { check } = useSession()
  const busy = saving.use()
  const online = useOnline()

  async function give(entry: Entry, event: MouseEvent<HTMLButtonElement>) {
    // The second click of a double tap, which may arrive after the first has been saved.
    if (event.detail > 1 || saving.get() !== null || !online) return
    const button = event.currentTarget
    const dogs = data!.dogs.length
    saving.set(entryKey(entry))
    // An older Undo would be replaced by what comes of this.
    message.clear()
    try {
      const outcome = await markGiven(entry)
      // What the items are due now is for the server to say: it may not be the date just sent.
      const [items] = await Promise.all([
        outcome.result === 'logged'
          ? apiFetch<CareItem[]>('/care-items').catch(() => undefined)
          : undefined,
        reloadShown(),
      ])

      // The button may be about to go away, and focus with it.
      const focused = document.activeElement
      const isSame = outcome.result === 'failed' || outcome.result === 'unsent'
      if (!isSame && (focused === button || focused === document.body)) {
        focusHeading()
      }
      const saved = outcome.events.map((each) => dogName(entry, each))
      const { failed, unconfirmed, already } = outcome
      const notSaved = failed.length > 0 ? ` Not saved for ${join(failed)}.` : ''
      const theirs = already.length > 0 ? ` It was already logged for ${join(already)}.` : ''
      const text = {
        logged: `${entry.name} logged for ${whom(entry, dogs)}.${nextDue(entry, items)}`,
        changed: 'This has already been updated. Nothing was logged.',
        partial:
          unconfirmed.length > 0
            ? `Saved for ${join(saved)}, but couldn't confirm ${join(unconfirmed)}.${notSaved}${theirs} Check the list before trying again.`
            : failed.length > 0
              ? `Saved for ${join(saved)}, but not for ${join(failed)}.${theirs} Try again for ${join(failed)}.`
              : `Saved for ${join(saved)}.${theirs}`,
        failed: `Couldn't confirm it saved.${theirs} Check the list before trying again.`,
        unsent: 'Nothing was logged.',
      }[outcome.result]
      message.show(
        text,
        outcome.events.length > 0
          ? { label: 'Undo', run: () => void undo(entry, outcome.events, dogs) }
          : undefined,
      )
      // Last, so that the notice takes focus.
      check(outcome.error)
    } finally {
      saving.set(null)
    }
  }

  /** Deletes what was just saved. Whatever can't be deleted is named, and can be tried again. */
  async function undo(entry: Entry, events: CareEvent[], dogs: number) {
    saving.set('undo')
    try {
      const left: CareEvent[] = []
      let problem: unknown
      let unsure = false
      for (const each of events) {
        try {
          await send('DELETE', `/care-events/${each.id}`)
        } catch (error) {
          // Already gone, which is what was wanted.
          if (error instanceof ApiError && error.status === 404) continue
          left.push(each)
          problem ??= error
          unsure ||= mayHaveHappened(error)
        }
      }
      await reloadShown()

      const names = join(left.map((each) => dogName(entry, each)))
      if (left.length === 0) {
        const ids = new Set(events.map((each) => each.care_item_id))
        const undone = { ...entry, items: entry.items.filter((item) => ids.has(item.id)) }
        message.show(`Undone: ${entry.name} for ${whom(undone, dogs)}.`)
        return
      }
      message.show(
        unsure
          ? `Couldn't confirm the undo. ${entry.name} may still be logged for ${names}.`
          : `Couldn't undo it all. ${entry.name} is still logged for ${names}.`,
        { label: 'Undo', run: () => void undo(entry, left, dogs) },
      )
      check(problem)
    } finally {
      saving.set(null)
    }
  }

  // What the headline is about, if that is one overdue thing. It then needs no row of its own.
  const lead = data?.overdue.length === 1 ? data.overdue[0] : undefined
  const clear = data && [data.overdue, data.needs_date, data.upcoming].every((list) => list.length === 0)
  const rows = (entries: Entry[]) =>
    entries.map((entry) => (
      <EntryRow
        key={entryKey(entry)}
        entry={entry}
        dogs={data!.dogs.length}
        busy={busy}
        online={online}
        onGive={give}
      />
    ))

  return (
    <>
      <header className="today-header">
        <div className="today-bar">
          <p className="today-date">{data && fullDay(data.today)}</p>
          <Link to="/settings" className="gear" aria-label="Settings">
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 8 H11 M17 8 H21 M3 16 H7 M13 16 H21" />
              <circle cx="14" cy="8" r="2.8" />
              <circle cx="10" cy="16" r="2.8" />
            </svg>
          </Link>
        </div>
        <Lead data={data} />
        {lead && (
          <LeadActions
            key={entryKey(lead)}
            entry={lead}
            dogs={data!.dogs.length}
            busy={busy}
            online={online}
            onGive={give}
          />
        )}
      </header>
      <Unfinished />
      {error && <LoadError error={error} reload={reload} offersProof />}
      {data && (
        <>
          <section className="rings" aria-label="Vaccines up to date">
            {data.dogs.map((dog) => {
              const count =
                dog.shots_total === 0
                  ? 'No vaccines yet'
                  : `${dog.shots_ok} of ${dog.shots_total} ${dog.shots_total === 1 ? 'vaccine' : 'vaccines'} current`
              return (
                <Link
                  key={dog.id}
                  to={`/dogs/${dog.id}`}
                  className="card ring-card"
                  aria-label={`${dog.name}, ${count}`}
                >
                  <Ring ok={dog.shots_ok} total={dog.shots_total}>
                    <DogFace name={dog.name} size={79.12} />
                  </Ring>
                  <strong>{dog.name}</strong>{' '}
                  <span className="muted">{count}</span>
                </Link>
              )
            })}
          </section>
          {data.overdue.length > 0 && !lead && (
            <section className="entries" aria-label="Overdue">
              <ul className="card">{rows(data.overdue)}</ul>
            </section>
          )}
          {data.needs_date.length > 0 && (
            <section className="entries" aria-labelledby="needs-date">
              <h2 id="needs-date">Needs a due date</h2>
              <ul className="card">{rows(data.needs_date)}</ul>
            </section>
          )}
          {data.upcoming.length > 0 && (
            <section className="entries" aria-labelledby="coming-up">
              <h2 id="coming-up">Coming up</h2>
              <ul className="card">{rows(data.upcoming)}</ul>
            </section>
          )}
          {clear && <AllClear next={data.next_later} dogs={data.dogs.length} />}
        </>
      )}
    </>
  )
}

/** The headline, with what belongs to it above, below and beside it. */
function Lead({ data }: { data?: Answer }) {
  const dogs = data?.dogs ?? []
  const overdue = data?.overdue ?? []
  const { headline, headline_late: late, headline_next: next } = data ?? {}
  const [first, ...others] = overdue.length === 1 ? overdue[0].items : []
  return (
    <div className="lead">
      <div className="lead-words">
        {next && dogs.length < 3 && (
          <div className="lead-faces">
            {dogs.map((dog) => (
              <DogFace key={dog.id} name={dog.name} size={96} />
            ))}
          </div>
        )}
        {overdue.length > 0 && (
          <p className="lead-overdue">
            <StatusMark status="overdue" size={18} />
            Overdue
          </p>
        )}
        <Heading title="Today">
          {headline && late ? (
            <>
              {headline.slice(0, -late.length)}
              <span className="late">{late}</span>
            </>
          ) : (
            headline
          )}
        </Heading>
        {next && <p className="lead-next">{next}</p>}
      </div>
      {first && others.length === 0 && <DogFace name={first.dog_name} size={92} />}
    </div>
  )
}

/** The one main button, for the one thing that is overdue. */
function LeadActions({ entry, dogs, busy, online, onGive }: RowProps) {
  const { items, kind, name } = entry
  if (canMark(entry)) {
    return <MarkButton {...{ entry, dogs, busy, online, onGive }} className="button" />
  }
  const what = kind === 'shot' ? 'Log the vaccine' : 'Log the med'
  const several = items.length > 1
  // A link can only name one item, so each dog gets its own, and none of them is the main one.
  return items.map((item) => (
    <Link key={item.id} to={logLink(entry, item)} className={several ? 'button secondary' : 'button'}>
      {several ? `${what} for ${item.dog_name}` : what}
      <span className="visually-hidden"> {several ? name : `${name} for ${item.dog_name}`}</span>
    </Link>
  ))
}

/** A form that was left half filled when the app was closed, which phones do by themselves. */
function Unfinished() {
  const [found, setFound] = useState(findUnfinished)
  const navigate = useNavigate()
  if (!found) return null
  return (
    <section className="unfinished" aria-labelledby="unfinished">
      <h2 id="unfinished">You have an unfinished record</h2>
      <button
        type="button"
        className="button secondary"
        onClick={() => {
          continueUnfinished(found)
          navigate(found.address)
        }}
      >
        Continue
      </button>
      <button
        type="button"
        className="discard"
        aria-label="Discard"
        onClick={() => {
          unfinished.clear()
          setFound(null)
          focusHeading()
        }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6 L18 18 M18 6 L6 18" />
        </svg>
      </button>
    </section>
  )
}

type RowProps = {
  entry: Entry
  dogs: number
  busy: string | null
  online: boolean
  onGive(entry: Entry, event: MouseEvent<HTMLButtonElement>): void
}

function MarkButton({ entry, dogs, busy, online, onGive, className }: RowProps & { className: string }) {
  return (
    // `aria-disabled`, because a disabled button would lose focus.
    <button
      type="button"
      className={className}
      aria-disabled={busy !== null || !online}
      onClick={(event) => onGive(entry, event)}
    >
      {busy === entryKey(entry) ? 'Saving…' : 'Mark given'}
      <span className="visually-hidden">
        {' '}
        {entry.name} for {whom(entry, dogs)}
      </span>
    </button>
  )
}

/** One thing to do, as a row in its list. */
function EntryRow({ entry, dogs, busy, online, onGive }: RowProps) {
  const { days, due, kind, name } = entry
  const overdue = days !== null && days < 0
  const given = isGiven(entry)
  const forWhom = whom(entry, dogs)
  const needsDate = due === null
  // Logging it again is not what a missing date asks for, so there it is the quieter choice.
  const look = needsDate ? 'button quiet' : 'button secondary'
  const several = entry.items.length > 1
  // With no next date and no repeat, it may just be over. Until it is stopped it stays here.
  const finished =
    needsDate && kind === 'med' && !repeats(entry)
      ? entry.items.filter((item) => item.latest_event_id !== null)
      : []

  return (
    <li className="entry">
      {overdue ? (
        <StatusMark status="overdue" />
      ) : (
        <span className="entry-day">
          {due === null ? (
            <StatusMark status="date_needed" />
          ) : (
            <>
              <span>{shortDay(due).split(' ')[0]}</span> <strong>{shortDay(due).split(' ')[1]}</strong>
            </>
          )}
        </span>
      )}
      <div className="entry-words">
        <p>
          <strong>{overdue ? `${name} for ${forWhom}` : name}</strong>
        </p>
        <p className="entry-when">
          {overdue ? (
            inDays(days)
          ) : (
            <>
              {days !== null && <StatusMark status="due_soon" size={14} />}
              {capital(forWhom)}, {days === null ? 'date needed' : inDays(days)}
            </>
          )}
        </p>
      </div>
      <div className="entry-actions">
        {needsDate &&
          entry.items.map((item) => (
            <Link
              key={item.id}
              {...dueDateLink(item.id, item.latest_event_id)}
              className="button secondary"
            >
              {several ? `Add due date for ${item.dog_name}` : 'Add due date'}
              <span className="visually-hidden">
                {' '}
                {several ? name : `${name} for ${item.dog_name}`}
              </span>
            </Link>
          ))}
        {given && (
          <p className="given-today">
            <StatusMark status="current" size={16} />
            Given today
          </p>
        )}
        {given &&
          // Mark given offers Undo only at first. The record is where it can be deleted later on.
          entry.items.map((item) => (
            <Link key={item.id} to={`/events/${item.latest_event_id}`} className="button secondary">
              {several ? `Undo or change for ${item.dog_name}` : 'Undo or change'}
              <span className="visually-hidden">
                {' '}
                {several ? name : `${name} for ${item.dog_name}`}
              </span>
            </Link>
          ))}
        {canMark(entry) ? (
          <MarkButton {...{ entry, dogs, busy, online, onGive }} className="button secondary" />
        ) : (
          // A link can only name one item, so each dog gets its own.
          entry.items.map((item) => (
            <Link
              key={item.id}
              to={logLink(entry, item)}
              className={look}
            >
              {several ? `Log it for ${item.dog_name}` : 'Log it'}
              <span className="visually-hidden">
                {' '}
                {several ? name : `${name} for ${item.dog_name}`}
              </span>
            </Link>
          ))
        )}
      </div>
      {finished.map((item) => (
        <Link key={item.id} to={`/settings/items/${item.id}`} className="finished">
          Finished? You can stop tracking it{several && ` for ${item.dog_name}`}
          <span className="visually-hidden"> {several ? name : `${name} for ${item.dog_name}`}</span>
        </Link>
      ))}
    </li>
  )
}

function AllClear({ next, dogs }: { next: Entry | null; dogs: number }) {
  return (
    <div className="card all-clear">
      <StatusMark status="current" size={44} />
      <p>
        <strong>Nothing due in the next 30 days</strong>
      </p>
      {next?.due && (
        <p className="muted">
          Next: {next.name} for {whom(next, dogs)}, {longDay(next.due)}
        </p>
      )}
    </div>
  )
}

/** All of an entry's items agree. */
function isGiven(entry: Entry): boolean {
  return entry.items.some((item) => item.given_today)
}

/** Only a med that repeats has a next date to suggest. */
function repeats(entry: Entry): boolean {
  return entry.items.every((item) => item.suggested_next_due !== null)
}

/** Whether one tap can log it. A second dose today has to be logged on purpose. */
function canMark(entry: Entry): boolean {
  return repeats(entry) && !isGiven(entry)
}

/** Where to log it, with the dog and the item chosen. */
function logLink(entry: Entry, item: Entry['items'][number]): string {
  return `/add?type=${entry.kind}&dog=${item.dog_id}&item=${item.id}`
}

/** Changes when the entry's dogs or date do. */
function entryKey(entry: Entry): string {
  return `${entry.items.map((item) => item.id).join('-')}:${entry.due}`
}

/** `Takumi`, `both dogs`, `all 3 dogs`, or the names when it is only some of them. */
function whom(entry: Entry, dogs: number): string {
  const count = entry.items.length
  if (count > 1 && count === dogs) return count === 2 ? 'both dogs' : `all ${count} dogs`
  return join(entry.items.map((item) => item.dog_name))
}

function dogName(entry: Entry, event: CareEvent): string {
  return entry.items.find((item) => item.id === event.care_item_id)!.dog_name
}

/** When the items are due next, or nothing if the server couldn't be asked. */
function nextDue(entry: Entry, items: CareItem[] | undefined): string {
  if (!items) return ''
  const dues = entry.items.map((item) => ({
    name: item.dog_name,
    due: items.find((other) => other.id === item.id)?.next_due,
  }))
  if (dues.some(({ due }) => !due)) return ''
  if (dues.every(({ due }) => due === dues[0].due)) return ` Next due ${shortDay(dues[0].due!)}.`
  return ` Next due ${dues.map(({ name, due }) => `${shortDay(due!)} for ${name}`).join(', ')}.`
}

/** `A`, `A and B` or `A, B and C`. */
function join(names: string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
