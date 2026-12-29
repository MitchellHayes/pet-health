import { type ReactNode, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'

import { ApiError, apiBlob, SessionExpiredError, UnreachableError } from '../api'
import { DogFace } from '../components/DogFace'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { PagesDialog } from '../components/Pages'
import { ShareButton, type ShareFile } from '../components/ShareButton'
import { StatusMark } from '../components/StatusMark'
import { longDay, moment } from '../dates'
import { loadFile } from '../files'
import { originalPath, summaryPath } from '../paths'
import { filesOf, reasonFor, savedFile, sync, useSavedProof } from '../proofStore'
import { statusOn, todayIn } from '../status'
import { lastProof } from '../storage'
import type { DocumentInfo, Dog, Proof, ProofVaccine } from '../types'
import { useLoad } from '../useLoad'
import { proofText, rabiesText } from '../words'
import { SeeDogs } from './Missing'

/** The dogs, from the server or as they were saved on the phone. */
function useDogs() {
  const { data, error, reload } = useLoad<Dog[]>('/dogs')
  const { copy } = useSavedProof()
  return { dogs: data ?? copy?.dogs, isEmpty: data?.length === 0, error, reload }
}

/** `/proof` shows the dog that was shown last, or the first one. */
export function FirstProof() {
  const { dogs, isEmpty, error, reload } = useDogs()
  if (isEmpty) return <Navigate to="/setup" replace />
  const dog = dogs?.find((each) => String(each.id) === lastProof.get()) ?? dogs?.[0]
  if (dog) return <Navigate to={`/proof/${dog.id}`} replace />
  return (
    <ProofScreen>
      <Heading title="Vaccine proof" />
      {error && <LoadError error={error} reload={reload} />}
    </ProofScreen>
  )
}

/**
 * What a front desk asks for: rabies first, then every other vaccine. The copy on the phone shows
 * at once, and the server's answer replaces it.
 */
export function DogProof() {
  const { dogId } = useParams()
  const { dogs, isEmpty } = useDogs()
  const { copy } = useSavedProof()
  const { data, error, reload } = useLoad<Proof>(`/dogs/${dogId}/vaccine-proof`)
  const saved = copy?.proofs[dogId!]
  const proof = data ?? saved
  const shownId = proof?.dog.id

  useEffect(() => {
    if (shownId !== undefined) lastProof.set(String(shownId))
  }, [shownId])

  if (isEmpty) return <Navigate to="/setup" replace />
  if (error instanceof ApiError && [404, 422].includes(error.status)) {
    return (
      <ProofScreen>
        <Heading title="That dog no longer exists" />
        <SeeDogs />
      </ProofScreen>
    )
  }
  return (
    <ProofScreen>
      <Heading title="Vaccine proof" />
      {/* With nothing to show, the error below says enough. */}
      {proof && <SavedLine isSaved={saved !== undefined} />}
      {dogs && dogs.length > 1 && (
        <nav aria-label="Choose a dog" className="segments">
          {dogs.map((each) => (
            <Link
              key={each.id}
              to={`/proof/${each.id}`}
              replace
              aria-current={String(each.id) === dogId ? 'page' : undefined}
            >
              <DogFace name={each.name} size={28} />
              {each.name}
            </Link>
          ))}
        </nav>
      )}
      {/* An old answer is still proof, and the line above says how old it is. */}
      {error && !proof && <LoadError error={error} reload={reload} />}
      {proof && <Vaccines key={proof.dog.id} proof={proof} fresh={data} saved={saved} />}
    </ProofScreen>
  )
}

/** Whether this dog's proof would open without a connection. It never says so too early. */
function SavedLine({ isSaved }: { isSaved: boolean }) {
  const { copy, saving, problem } = useSavedProof()
  // With no connection or session, the older copy is all there can be, and it is whole.
  const isStuck =
    problem !== null &&
    !(problem instanceof UnreachableError || problem instanceof SessionExpiredError)
  const isGood = isSaved && !isStuck
  const updated = copy && moment(copy.savedAt)
  return (
    <div className="saved-line">
      <p aria-live="polite" className={isGood ? 'is-saved' : undefined}>
        {isGood && <StatusMark status="current" size={18} />}
        <span>
          {isGood
            ? `Saved offline, updated ${updated}`
            : saving
              ? 'Saving for offline…'
              : isSaved
                ? `Not saved offline since ${updated}. ${reasonFor(problem!)}`
                : `Not saved offline. ${problem ? reasonFor(problem) : ''}`}
        </span>
      </p>
      {!isGood && !saving && (
        <button type="button" className="button secondary" onClick={() => void sync()}>
          Try again
        </button>
      )}
    </div>
  )
}

/** Light whatever the theme is, for bright front desks. The style sheet looks for the class. */
function ProofScreen({ children }: { children: ReactNode }) {
  return <div className="proof">{children}</div>
}

/** The date where the dogs live. It goes on by itself, also in an app that stays open. */
function useToday(timeZone: string): string {
  const [today, setToday] = useState(() => todayIn(timeZone))
  useEffect(() => {
    const look = () => setToday(todayIn(timeZone))
    look()
    const timer = setInterval(look, 60_000)
    // A phone stops the timer while the app is out of sight.
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [timeZone])
  return today
}

/**
 * The summary PDF, and the day it was made. The one on the phone will do only if it says the same
 * as the screen.
 */
function useSummary(proof: Proof, fresh?: Proof, saved?: Proof) {
  const path = summaryPath(proof.dog.id)
  const { copy } = useSavedProof()
  const [made, setMade] = useState<{ blob: Blob; day: string } | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let isCurrent = true
    setError(null)
    setMade(null)
    async function load() {
      const isSame = saved && (!fresh || JSON.stringify(fresh) === JSON.stringify(saved))
      const kept = isSame ? await savedFile(path) : null
      if (kept) return { blob: kept, day: saved!.today }
      return { blob: await apiBlob(path), day: proof.today }
    }
    load().then(
      (result) => isCurrent && setMade(result),
      (problem: Error) => isCurrent && setError(problem),
    )
    return () => {
      isCurrent = false
    }
    // A new copy, or a new answer, may come with another summary.
  }, [path, fresh, copy, tries])

  return { made, error, reload: () => setTries((count) => count + 1) }
}

/** The rabies paperwork and the summary, or nothing until all of it has loaded. */
function useToKeep(proof: Proof, summary?: ShareFile): ShareFile[] | undefined {
  const [certificates, setCertificates] = useState<ShareFile[]>()
  const { copy } = useSavedProof()
  const files = filesOf({ ...proof, vaccines: proof.vaccines.filter((each) => each.is_rabies) })
  const ids = files.map((each) => each.id).join()
  useEffect(() => {
    let isCurrent = true
    setCertificates(undefined)
    Promise.all(
      files.map(async (file) => ({
        blob: await loadFile(originalPath(file.id)),
        name: file.original_name,
      })),
    ).then(
      (loaded) => isCurrent && setCertificates(loaded),
      // It comes with the next copy.
      () => {},
    )
    return () => {
      isCurrent = false
    }
  }, [ids, copy])
  return certificates && summary && [...certificates, summary]
}

function Vaccines({ proof, fresh, saved }: { proof: Proof; fresh?: Proof; saved?: Proof }) {
  const { dog } = proof
  const today = useToday(proof.tz)
  const { made, error, reload } = useSummary(proof, fresh, saved)
  const summary = made
    ? { blob: made.blob, name: `${dog.name} vaccine summary ${made.day}.pdf` }
    : undefined
  const toKeep = useToKeep(proof, summary)
  // Not the server's status, which was right on the day it answered.
  const vaccines = proof.vaccines.map((each) => ({
    ...each,
    status: statusOn(each.next_due, each.events.length > 0, today),
  }))
  const rabies = vaccines.filter((each) => each.is_rabies)
  const others = vaccines.filter((each) => !each.is_rabies)

  return (
    <>
      <section className="rabies-card" aria-labelledby="proof-dog">
        <div className="proof-dog" data-dog={dog.name}>
          <DogFace name={dog.name} size={64} />
          <div>
            <h2 id="proof-dog">{dog.name}</h2>
            <p>
              {dog.breed}, {dog.sex}
            </p>
          </div>
        </div>
        {rabies.length === 0 && (
          <div className="rabies gap">
            <StatusMark status="not_given" />
            <p className="rabies-main">Rabies isn't tracked</p>
          </div>
        )}
        {rabies.map((each) => (
          <Rabies key={each.item_id} vaccine={each} today={today} />
        ))}
      </section>
      {rabies.map((each) => (
        <Certificates key={each.item_id} vaccine={each} />
      ))}
      <section className="card" aria-labelledby="other-vaccines">
        <h2 id="other-vaccines">Other vaccines</h2>
        {others.length === 0 && <p className="muted">None are tracked</p>}
        {others.length > 0 && (
          <ul className="rows">
            {others.map((each) => (
              <Row key={each.item_id} vaccine={each} today={today} />
            ))}
          </ul>
        )}
      </section>
      <ShareButton
        files={summary && [summary]}
        label="Share vaccine summary"
        className="button secondary ink large"
      />
      {error && !(error instanceof SessionExpiredError) && (
        <div className="card">
          <p role="alert">Couldn't load the summary. {error.message}</p>
          <button type="button" className="button" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      <div className="keep-copy">
        <ShareButton files={toKeep} label="Save a copy to Files" className="button quiet" />
        <p className="hint">An iPhone can clear what an app has saved. A copy in Files stays.</p>
      </div>
    </>
  )
}

function Rabies({ vaccine, today }: { vaccine: ProofVaccine; today: string }) {
  const { lead, main } = rabiesText(vaccine, today)
  const isGood = vaccine.events.length > 0 && ['current', 'due_soon'].includes(vaccine.status)
  const look = isGood ? 'good' : vaccine.status === 'overdue' ? 'late' : 'gap'
  return (
    <div className={`rabies ${look}`}>
      <StatusMark status={vaccine.events.length > 0 ? vaccine.status : 'not_given'} />
      <div>
        <p>
          {main ? (
            <>
              {lead} <strong className="rabies-main">{main}</strong>
            </>
          ) : (
            <strong className="rabies-main">{lead}</strong>
          )}
        </p>
        {vaccine.events.map((event) => (
          <p key={event.id} className="rabies-given">
            Given {longDay(event.given_on)}. {event.tag_number ? `Tag: ${event.tag_number}` : 'No tag number'}
          </p>
        ))}
      </div>
    </div>
  )
}

/** A way to each certificate there is, and to adding each that is missing. */
function Certificates({ vaccine }: { vaccine: ProofVaccine }) {
  const [shown, setShown] = useState<DocumentInfo | null>(null)
  const files = vaccine.events.flatMap((each) => each.document ?? [])
  // Two records can share one file.
  const different = files.filter((file, at) => files.findIndex((each) => each.id === file.id) === at)
  const tagsOf = (file: DocumentInfo) =>
    vaccine.events
      .filter((each) => each.document?.id === file.id && each.tag_number)
      .map((each) => each.tag_number)
      .join(' and ')
  return (
    <>
      {different.map((file) => (
        <button key={file.id} type="button" className="button ink large" onClick={() => setShown(file)}>
          <span>
            Show rabies certificate
            {different.length > 1 && ` for ${tagsOf(file) ? `tag ${tagsOf(file)}` : file.original_name}`}
          </span>
        </button>
      ))}
      {vaccine.events
        .filter((each) => !each.document)
        .map((each) => (
          <div key={each.id} className="no-certificate">
            <p>
              No certificate attached
              {vaccine.events.length > 1 && each.tag_number && ` for tag ${each.tag_number}`}
            </p>
            <Link to={`/events/${each.id}`} className="button quiet">
              Add it
            </Link>
          </div>
        ))}
      {shown && <PagesDialog document={shown} onClose={() => setShown(null)} canShare />}
    </>
  )
}

function Row({ vaccine, today }: { vaccine: ProofVaccine; today: string }) {
  const [shown, setShown] = useState<DocumentInfo | null>(null)
  const { events, status, next_due: due } = vaccine
  const wasGiven = events.length > 0
  return (
    <li className="status-row">
      <StatusMark status={wasGiven ? status : 'not_given'} size={22} />
      <div className="proof-row">
        <div className="name-and-status">
          <div>
            <strong>{vaccine.name}</strong>
          </div>
          <span className={`status-words ${wasGiven ? status : ''}`}>{proofText(vaccine, today)}</span>
        </div>
        {!wasGiven && (
          <span className="muted">Not given yet{due && `, due ${longDay(due)}`}</span>
        )}
        {events.map((event) => (
          <span key={event.id} className="proof-event">
            <span className="muted">
              Given {longDay(event.given_on)}
              {events.length > 1 &&
                event.next_due_as_printed &&
                `, next due ${longDay(event.next_due_as_printed)}`}
            </span>
            {event.document && (
              <button
                type="button"
                className="button quiet"
                onClick={() => setShown(event.document)}
              >
                Paperwork<span className="visually-hidden"> for {vaccine.name}</span>
              </button>
            )}
          </span>
        ))}
      </div>
      {shown && <PagesDialog document={shown} onClose={() => setShown(null)} canShare />}
    </li>
  )
}
