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
        <div>
          <p className="today-date">{data && fullDay(data.today)}</p>
          <Link to="/settings" className="gear" aria-label="Settings">
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M10.3 2.5 H13.7 L14.3 5.3 L16.2 6.4 L18.9 5.5 L20.6 8.5 L18.5 10.4 V13.6 L20.6 15.5 L18.9 18.5 L16.2 17.6 L14.3 18.7 L13.7 21.5 H10.3 L9.7 18.7 L7.8 17.6 L5.1 18.5 L3.4 15.5 L5.5 13.6 V10.4 L3.4 8.5 L5.1 5.5 L7.8 6.4 L9.7 5.3Z" />
            </svg>
          </Link>
        </div>
        <Heading title="Today">{data?.headline}</Heading>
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
          {data.overdue.length > 0 && (
            <section className="entries" aria-label="Overdue">
              <ul>{rows(data.overdue)}</ul>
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

/** A form that was left half filled when the app was closed, which phones do by themselves. */
function Unfinished() {
  const [found, setFound] = useState(findUnfinished)
  const navigate = useNavigate()
  if (!found) return null
  return (
    <section className="card" aria-labelledby="unfinished">
      <h2 id="unfinished">You have an unfinished record</h2>
      <div className="unfinished-actions">
        <button
          type="button"
          className="button"
          onClick={() => {
            continueUnfinished(found)
            navigate(found.address)
          }}
        >
          Continue
        </button>
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            unfinished.clear()
            setFound(null)
            focusHeading()
          }}
        >
          Discard
        </button>
      </div>
    </section>
  )
}

/** One thing to do: a red card if it is overdue, otherwise a row in its list. */
function EntryRow({
  entry,
  dogs,
  busy,
  online,
  onGive,
}: {
  entry: Entry
  dogs: number
  busy: string | null
  online: boolean
  onGive(entry: Entry, event: MouseEvent<HTMLButtonElement>): void
}) {
  const { days, due, kind, name } = entry
  const overdue = days !== null && days < 0
  // All of an entry's items agree. A second dose today has to be logged on purpose.
  const given = entry.items.some((item) => item.given_today)
  // Only a med that repeats has a next date to suggest.
  const repeats = entry.items.every((item) => item.suggested_next_due !== null)
  const forWhom = whom(entry, dogs)
  const needsDate = due === null
  // Logging it again is not what a missing date asks for, so there it is the quieter choice.
  const look = overdue ? 'button danger' : needsDate ? 'button quiet' : 'button secondary'
  const several = entry.items.length > 1
  // With no next date and no repeat, it may just be over. Until it is stopped it stays here.
  const finished =
    needsDate && kind === 'med' && !repeats
      ? entry.items.filter((item) => item.latest_event_id !== null)
      : []

  return (
    <li className={overdue ? 'entry overdue-card' : 'entry'}>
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
        {repeats && !given ? (
          // `aria-disabled`, because a disabled button would lose focus.
          <button
            type="button"
            className={needsDate ? 'button secondary' : look}
            aria-disabled={busy !== null || !online}
            onClick={(event) => onGive(entry, event)}
          >
            {busy === entryKey(entry) ? 'Saving…' : 'Mark given'}
            <span className="visually-hidden">
              {' '}
              {name} for {forWhom}
            </span>
          </button>
        ) : (
          // A link can only name one item, so each dog gets its own.
          entry.items.map((item) => (
            <Link
              key={item.id}
              to={`/add?type=${kind}&dog=${item.dog_id}&item=${item.id}`}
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
