import { type ReactNode, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'

import { ApiError } from '../api'
import { DogFace } from '../components/DogFace'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { PagesDialog } from '../components/Pages'
import { ShareButton } from '../components/ShareButton'
import { StatusMark } from '../components/StatusMark'
import { longDay } from '../dates'
import { summaryPath, useFile } from '../files'
import { statusOn, todayIn } from '../status'
import { lastProof } from '../storage'
import type { DocumentInfo, Dog, Proof, ProofVaccine } from '../types'
import { useLoad } from '../useLoad'
import { proofText, rabiesText } from '../words'
import { SeeDogs } from './Missing'

/** `/proof` shows the dog that was shown last, or the first one. */
export function FirstProof() {
  const { data, error, reload } = useLoad<Dog[]>('/dogs')
  if (data?.length === 0) return <Navigate to="/setup" replace />
  const dog = data && (data.find((each) => String(each.id) === lastProof.get()) ?? data[0])
  if (dog) return <Navigate to={`/proof/${dog.id}`} replace />
  return (
    <ProofScreen>
      <Heading title="Vaccine proof" />
      {error && <LoadError error={error} reload={reload} />}
    </ProofScreen>
  )
}

/** What a front desk asks for: rabies first, then every other vaccine. */
export function DogProof() {
  const { dogId } = useParams()
  const dogs = useLoad<Dog[]>('/dogs')
  const { data: proof, error, reload } = useLoad<Proof>(`/dogs/${dogId}/vaccine-proof`)

  useEffect(() => {
    if (proof) lastProof.set(String(proof.dog.id))
  }, [proof])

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
      {dogs.data && dogs.data.length > 1 && (
        <nav aria-label="Choose a dog" className="segments">
          {dogs.data.map((each) => (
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
      {error && <LoadError error={error} reload={reload} />}
      {proof && <Vaccines key={proof.dog.id} proof={proof} />}
    </ProofScreen>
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

function Vaccines({ proof }: { proof: Proof }) {
  const { dog } = proof
  const today = useToday(proof.tz)
  const summary = useFile(summaryPath(dog.id))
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
        files={
          summary.blob && [
            { blob: summary.blob, name: `${dog.name} vaccine summary ${proof.today}.pdf` },
          ]
        }
        label="Share vaccine summary"
        className="button secondary ink large"
      />
      {summary.error && (
        <div className="card">
          <p role="alert">Couldn't load the summary. {summary.error.message}</p>
          <button type="button" className="button" onClick={summary.reload}>
            Try again
          </button>
        </div>
      )}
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
