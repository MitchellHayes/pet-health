import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { Chevron } from '../components/Chevron'
import { PetFace } from '../components/PetFace'
import { focusHeading, Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { MarkButton } from '../components/MarkButton'
import { StatusMark } from '../components/StatusMark'
import { VaccineBar } from '../components/VaccineBar'
import { fullDay, shortDay } from '../dates'
import { dueDateLink } from '../forms/dueDate'
import { continueUnfinished, findUnfinished } from '../forms/useDraft'
import { isMany } from '../pets'
import { unfinished } from '../storage'
import type { Entry, Today as Answer } from '../types'
import { useLoad } from '../useLoad'
import { canMark, entryKey, isGiven, type Marking, repeats, useMarkGiven, whom } from '../useMarkGiven'
import { capital, currentText, inDays } from '../words'

export function Today() {
  const { data, error, reload } = useLoad<Answer>('/today')
  const marking = useMarkGiven()
  // What the headline is about, if that is one overdue thing. It then needs no row of its own.
  const lead = data?.overdue.length === 1 ? data.overdue[0] : undefined
  const rows = (entries: Entry[]) =>
    entries.map((entry) => (
      <EntryRow
        key={entryKey(entry)}
        entry={entry}
        pets={data!.pets}
        marking={marking}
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
            pets={data!.pets}
            marking={marking}
          />
        )}
      </header>
      <Unfinished />
      {error && <LoadError error={error} reload={reload} offersProof />}
      {data && (
        <>
          {data.overdue.length > 0 && !lead && (
            <section className="entries" aria-label="Overdue">
              <ul>{rows(data.overdue)}</ul>
            </section>
          )}
          {data.needs_date.length > 0 && (
            <section className="entries" aria-labelledby="needs-date">
              <h2 id="needs-date">Needs a due date</h2>
              <ul>{rows(data.needs_date)}</ul>
            </section>
          )}
          {data.upcoming.length > 0 && (
            <section className="entries" aria-labelledby="next-days">
              <h2 id="next-days">Next 30 days</h2>
              <ul>{rows(data.upcoming)}</ul>
            </section>
          )}
          <section className="pet-tiles" aria-label="Vaccines up to date">
            {byNeed(data.pets).map((pet) => {
              const count = currentText(pet.shots_ok, pet.shots_total)
              return (
                <Link
                  key={pet.id}
                  to={`/pets/${pet.id}`}
                  className="card pet-tile"
                  aria-label={`${pet.name}, ${count}`}
                >
                  <span className="pet-tile-top">
                    <PetFace pet={pet} size={40} />
                    <span className="pet-tile-words">
                      <strong>{pet.name}</strong> <span className="muted">{count}</span>
                    </span>
                  </span>
                  <VaccineBar vaccines={pet.vaccines} />
                </Link>
              )
            })}
          </section>
        </>
      )}
    </>
  )
}

/** With more tiles than this, the ones that need something come first. */
const MOST = 6

/** The pets in their own order, or with so many, those with a vaccine that isn't current first. */
function byNeed(pets: Answer['pets']): Answer['pets'] {
  if (pets.length <= MOST) return pets
  const needs = (pet: Answer['pets'][number]) => pet.vaccines.some((each) => each !== 'current')
  return [...pets.filter(needs), ...pets.filter((pet) => !needs(pet))]
}

/** The headline, with what belongs to it above, below and beside it. */
function Lead({ data }: { data?: Answer }) {
  const pets = data?.pets ?? []
  const overdue = data?.overdue ?? []
  const { headline, headline_late: late, headline_next: next } = data ?? {}
  const [first, ...others] = overdue.length === 1 ? overdue[0].items : []
  const who = first && others.length === 0 && pets.find(({ id }) => id === first.pet_id)
  return (
    <div className="lead">
      <div className="lead-words">
        {next && !isMany(pets) && (
          <div className="lead-faces">
            {pets.map((pet) => (
              <PetFace key={pet.id} pet={pet} size={96} />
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
      {who && <PetFace pet={who} size={92} />}
    </div>
  )
}

type RowProps = { entry: Entry; pets: Answer['pets']; marking: Marking }

/** The one main button, for the one thing that is overdue. */
function LeadActions({ entry, pets, marking }: RowProps) {
  const { items, kind, name } = entry
  if (canMark(entry)) {
    return <MarkButton {...{ entry, pets, marking }} className="button" />
  }
  const what = kind === 'shot' ? 'Log the vaccine' : 'Log the med'
  const several = items.length > 1
  // A link can only name one item, so each pet gets its own, and none of them is the main one.
  return items.map((item) => (
    <Link key={item.id} to={logLink(entry, item)} className={several ? 'button secondary' : 'button'}>
      {several ? `${what} for ${item.pet_name}` : what}
      <span className="visually-hidden"> {several ? name : `${name} for ${item.pet_name}`}</span>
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

/** One thing to do, as a row in its list. */
function EntryRow({ entry, pets, marking }: RowProps) {
  const { days, due, kind, name } = entry
  const given = isGiven(entry)
  const forWhom = whom(entry, pets)
  const needsDate = due === null
  const several = entry.items.length > 1
  // With no next date and no repeat, it may just be over. Until it is stopped it stays here.
  const finished =
    needsDate && kind === 'med' && !repeats(entry)
      ? entry.items.filter((item) => item.latest_event_id !== null)
      : []
  const overdue = days !== null && days < 0
  // What isn't due yet and can't be done in one tap needs no button: the row opens its form.
  const [only] = entry.items
  const who = pets.find(({ id }) => id === only.pet_id)
  const opens = days !== null && days > 0 && !several && !given && !canMark(entry)
  // Said only of a vaccine. An older dose may never have been entered, so it isn't "the first".
  const noRecord = kind === 'shot' && !needsDate && !overdue && only.latest_event_id === null

  const what = (
    <>
      <span className="entry-day">
        {overdue || needsDate ? (
          <StatusMark status={overdue ? 'overdue' : 'date_needed'} size={24} />
        ) : (
          shortDay(due)
        )}
      </span>{' '}
      <span className="entry-words">
        <strong>{name}</strong>{' '}
        <span className="entry-when">
          {capital(forWhom)}
          {noRecord && ', no record yet'}, {days === null ? 'date needed' : lowerFirst(inDays(days))}
        </span>
      </span>
    </>
  )
  if (opens) {
    return (
      <li>
        <Link to={logLink(entry, only)} className="entry">
          {what}
          <span className="entry-end">
            {who && <PetFace pet={who} size={32} />}
            <Chevron />
          </span>
          <span className="visually-hidden">. Log it</span>
        </Link>
      </li>
    )
  }

  return (
    <li className="entry">
      {what}
      <div className="entry-actions">
        {needsDate &&
          entry.items.map((item) => (
            <Link
              key={item.id}
              {...dueDateLink(item.id, item.latest_event_id)}
              className="button secondary"
            >
              {several ? `Add due date for ${item.pet_name}` : 'Add due date'}
              <span className="visually-hidden">
                {' '}
                {several ? name : `${name} for ${item.pet_name}`}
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
              {several ? `Undo or change for ${item.pet_name}` : 'Undo or change'}
              <span className="visually-hidden">
                {' '}
                {several ? name : `${name} for ${item.pet_name}`}
              </span>
            </Link>
          ))}
        {canMark(entry) ? (
          <MarkButton {...{ entry, pets, marking }} className="button secondary" />
        ) : (
          // A link can only name one item, so each pet gets its own.
          entry.items.map((item) => (
            <Link
              key={item.id}
              to={logLink(entry, item)}
              // Logging it again is not what a missing date asks for, so there it is quieter.
              className={needsDate ? 'button quiet' : 'button secondary'}
            >
              {several ? `Log it for ${item.pet_name}` : 'Log it'}
              <span className="visually-hidden">
                {' '}
                {several ? name : `${name} for ${item.pet_name}`}
              </span>
            </Link>
          ))
        )}
      </div>
      {finished.map((item) => (
        <Link key={item.id} to={`/settings/items/${item.id}`} className="finished">
          Finished? You can stop tracking it{several && ` for ${item.pet_name}`}
          <span className="visually-hidden"> {several ? name : `${name} for ${item.pet_name}`}</span>
        </Link>
      ))}
    </li>
  )
}

/** Where to log it, with the pet and the item chosen. */
function logLink(entry: Entry, item: Entry['items'][number]): string {
  return `/add?type=${entry.kind}&pet=${item.pet_id}&item=${item.id}`
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
}
