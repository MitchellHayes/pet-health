import { type ReactNode, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'

import { ApiError, apiBlob, SessionExpiredError, UnreachableError } from '../api'
import type { Faced } from '../components/FaceRow'
import { PetFace } from '../components/PetFace'
import { PetNames, withShown } from '../components/PetNames'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { PagesDialog } from '../components/Pages'
import { ShareButton, type ShareFile } from '../components/ShareButton'
import { StatusMark } from '../components/StatusMark'
import { longDay, moment } from '../dates'
import { loadFile } from '../files'
import { originalPath, summaryPath } from '../paths'
import { isMany } from '../pets'
import { filesOf, reasonFor, savedFile, sync, useSavedProof } from '../proofStore'
import { statusOn, todayIn } from '../status'
import { lastProof } from '../storage'
import type { DocumentInfo, Pet, Proof, ProofVaccine, Status } from '../types'
import { useLoad } from '../useLoad'
import { breedOf, proofText, rabiesText } from '../words'
import { SeePets } from './Missing'

/** The pets, from the server or as they were saved on the phone. */
function usePets() {
  const { data, error, reload } = useLoad<Pet[]>('/pets')
  const { copy } = useSavedProof()
  return { pets: data ?? copy?.pets, isEmpty: data?.length === 0, error, reload }
}

/** `/proof` shows the pet that was shown last, or the first one. */
export function FirstProof() {
  const { pets, isEmpty, error, reload } = usePets()
  if (isEmpty) return <Navigate to="/" replace />
  const pet = pets?.find((each) => String(each.id) === lastProof.get()) ?? pets?.[0]
  if (pet) return <Navigate to={`/proof/${pet.id}`} replace />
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
export function PetProof() {
  const { petId } = useParams()
  const { pets, isEmpty } = usePets()
  const { copy } = useSavedProof()
  const { data, error, reload } = useLoad<Proof>(`/pets/${petId}/vaccine-proof`)
  const saved = copy?.proofs[petId!]
  const proof = data ?? saved
  const shownId = proof?.pet.id

  useEffect(() => {
    if (shownId !== undefined) lastProof.set(String(shownId))
  }, [shownId])

  if (isEmpty) return <Navigate to="/" replace />
  if (error instanceof ApiError && [404, 422].includes(error.status)) {
    return (
      <ProofScreen>
        <Heading title="That pet no longer exists" />
        <SeePets />
      </ProofScreen>
    )
  }
  const pet = pets?.find((each) => String(each.id) === petId) ?? proof?.pet
  const all = withShown<Faced>(pets ?? [], pet)
  return (
    <ProofScreen>
      <header className="proof-header" data-color={pet?.color}>
        {/* With nothing to show, the error below says enough. */}
        {proof && <SavedLine isSaved={saved !== undefined} />}
        <div className="lead">
          <div className="lead-words">
            <PetNames
              pets={all}
              shown={pet}
              fallback="Vaccine proof"
              path={(id) => `/proof/${id}`}
              suffix=", vaccine proof"
              replace
            />
            {pet && (
              <p>
                {breedOf(pet)}, {pet.sex}
              </p>
            )}
          </div>
          {pet && !isMany(all) && <PetFace pet={pet} size={116} />}
        </div>
      </header>
      {/* An old answer is still proof, and the line above says how old it is. */}
      {error && !proof && <LoadError error={error} reload={reload} />}
      {proof && <Vaccines key={proof.pet.id} proof={proof} fresh={data} saved={saved} />}
    </ProofScreen>
  )
}

/** Whether this pet's proof would open without a connection. It never says so too early. */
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
      <p aria-live="polite">
        {(isGood || !saving) && <StatusMark status={isGood ? 'current' : 'overdue'} size={16} />}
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
        <button type="button" className="button" onClick={() => void sync()}>
          Try again
        </button>
      )}
    </div>
  )
}

/** The style sheet looks for the class, because the page and the tab bar have colors of their own here. */
function ProofScreen({ children }: { children: ReactNode }) {
  return <div className="proof">{children}</div>
}

/** The date where the pets live. It goes on by itself, also in an app that stays open. */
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
  const path = summaryPath(proof.pet.id)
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
  const today = useToday(proof.tz)
  const { made, error, reload } = useSummary(proof, fresh, saved)
  const summary = made
    ? { blob: made.blob, name: `${proof.pet.name} vaccine summary ${made.day}.pdf` }
    : undefined
  const toKeep = useToKeep(proof, summary)
  // Not the server's status, which was right on the day it answered.
  const vaccines = proof.vaccines.map((each) => ({
    ...each,
    status: statusOn(each.next_due, each.events.length > 0, today),
  }))
  const rabies = vaccines.filter((each) => each.is_rabies)
  const others = vaccines.filter((each) => !each.is_rabies)
  const certificates = filesOf({ ...proof, vaccines: rabies })

  return (
    <>
      <section className="rabies-section" aria-label="Rabies">
        {rabies.length === 0 && (
          <div className="rabies gap">
            <RabiesWords status="not_given" lead="Rabies isn't tracked" />
          </div>
        )}
        {rabies.map((each) => (
          <Rabies key={each.item_id} vaccine={each} today={today} hasOneFile={certificates.length === 1} />
        ))}
      </section>
      <section className="proof-others" aria-labelledby="other-vaccines">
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
      {error && !(error instanceof SessionExpiredError) && (
        <div className="card">
          <p role="alert">Couldn't load the summary. {error.message}</p>
          <button type="button" className="button secondary" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      <div className="keep-copy">
        <ShareButton files={summary && [summary]} label="Share vaccine summary" />
        <ShareButton files={toKeep} label="Save a copy to Files" className="button quiet" />
        <p className="hint">An iPhone can clear what an app has saved. A copy in Files stays.</p>
      </div>
    </>
  )
}

function Rabies({
  vaccine,
  today,
  hasOneFile,
}: {
  vaccine: ProofVaccine
  today: string
  hasOneFile: boolean
}) {
  const wasGiven = vaccine.events.length > 0
  const isGood = wasGiven && ['current', 'due_soon'].includes(vaccine.status)
  const look = isGood ? 'good' : vaccine.status === 'overdue' ? 'past' : 'gap'
  return (
    <div className={`rabies ${look} ${wasGiven ? 'given' : ''}`}>
      <RabiesWords status={wasGiven ? vaccine.status : 'not_given'} {...rabiesText(vaccine, today)} />
      {vaccine.events.map((event) => (
        <dl key={event.id}>
          <div>
            <dt>Given</dt>
            <dd>{longDay(event.given_on)}</dd>
          </div>
          <div>
            <dt>Tag number</dt>
            <dd>{event.tag_number || 'None'}</dd>
          </div>
        </dl>
      ))}
      <Certificates vaccine={vaccine} hasOneFile={hasOneFile} />
    </div>
  )
}

/** The date in the largest type there is, under what it means. Without a date, the words are large. */
function RabiesWords({ status, lead, main }: { status: Status; lead: string; main?: string }) {
  if (!main) {
    return (
      <p className="rabies-only">
        <StatusMark status={status} />
        <strong className="rabies-main">{lead}</strong>
      </p>
    )
  }
  return (
    <p>
      <span className="rabies-lead">
        <StatusMark status={status} size={20} />
        <span>{lead}</span>
      </span>{' '}
      <strong className="rabies-main">{main}</strong>
    </p>
  )
}

/**
 * A way to each certificate there is, and to adding each that is missing. Only one that stands
 * alone is the main button: several matter as much as each other.
 */
function Certificates({ vaccine, hasOneFile }: { vaccine: ProofVaccine; hasOneFile: boolean }) {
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
        <button
          key={file.id}
          type="button"
          className={hasOneFile ? 'button' : 'button secondary'}
          onClick={() => setShown(file)}
        >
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
      <StatusMark status={wasGiven ? status : 'not_given'} size={20} />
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
