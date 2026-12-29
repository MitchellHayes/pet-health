import { type ReactNode, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'

import { ApiError, apiFetch, mayHaveHappened, send, SessionExpiredError } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EditHeader } from '../components/FormHeader'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { longDay } from '../dates'
import { EventForm } from '../forms/EventForm'
import { FormProblem, useSubmit } from '../forms/useSubmit'
import { VisitForm } from '../forms/VisitForm'
import { WeightForm } from '../forms/WeightForm'
import type { CareEvent, CareItem, DocumentInfo, Today, Visit, Weight } from '../types'
import { useLoad } from '../useLoad'
import { who } from '../words'
import { SeeDogs } from './Missing'

export function EditEvent() {
  const { id } = useParams()
  const event = useLoad<CareEvent>(`/care-events/${id}`)
  const item = useLoad<CareItem>(event.data ? `/care-items/${event.data.care_item_id}` : null)
  return (
    <EditScreen
      path="/care-events"
      record={event}
      other={item}
      name={item.data?.name ?? ''}
      dogId={item.data?.dog_id}
      paperwork={event.data?.document}
      about={(data) => `given ${longDay(data.given_on)}, added by ${who(data.created_by)}`}
      note={event.data && `Added by ${who(event.data.created_by)}`}
      warning="The due date will be worked out again from the records that are left."
    >
      {(data, form) => <EventForm item={item.data!} event={data} {...form} />}
    </EditScreen>
  )
}

export function EditVisit() {
  const { id } = useParams()
  const visit = useLoad<Visit>(`/visits/${id}`)
  return (
    <EditScreen
      path="/visits"
      record={visit}
      name="Visit"
      dogId={visit.data?.dog_id}
      paperwork={visit.data?.document}
      about={(data) => longDay(data.visited_on)}
    >
      {(data, form) => <VisitForm dogId={data.dog_id} visit={data} {...form} />}
    </EditScreen>
  )
}

export function EditWeight() {
  const { id } = useParams()
  const weight = useLoad<Weight>(`/weights/${id}`)
  return (
    <EditScreen
      path="/weights"
      record={weight}
      name="Weight"
      dogId={weight.data?.dog_id}
      about={(data) => `${data.weight_lb} lb, ${longDay(data.weighed_on)}`}
    >
      {(data, form) => <WeightForm dogId={data.dog_id} weight={data} {...form} />}
    </EditScreen>
  )
}

type Loading<T> = ReturnType<typeof useLoad<T>>

/** What every form here is given besides its record. */
type FormProps = {
  today: string
  dogName: string
  onSaving(saving: boolean): void
  onSaved(): void
}

/** A record's form, and a way to delete it. The record is read again each time this opens. */
function EditScreen<T extends { id: number }>({
  path,
  record,
  other,
  name,
  dogId,
  paperwork,
  about,
  note,
  warning,
  children,
}: {
  /** Where records of this sort are in the API. */
  path: string
  record: Loading<T>
  /** Something else the form can't do without. */
  other?: Loading<unknown>
  /** What was given, or `Visit` or `Weight`. */
  name: string
  dogId?: number
  /** The file it has, if it has one. */
  paperwork?: DocumentInfo | null
  /** Tells the record apart from others by the same name, before deleting it. */
  about(record: T): string
  /** A line under the title. */
  note?: string
  warning?: string
  children(record: T, form: FormProps): ReactNode
}) {
  const today = useLoad<Today>('/today')
  const navigate = useNavigate()
  const message = useMessage()
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const dog = today.data?.dogs.find((each) => each.id === dogId)
  const isGone = isMissing(record.error)
  const failed = [record, other, today].find((each) => each?.error)
  const { data } = record
  // An item's name is its own, but a visit or weight is a plain word.
  const noun = other ? name : name.toLowerCase()
  const title = isGone
    ? 'That record no longer exists'
    : dog
      ? `Edit ${noun} for ${dog.name}`
      : 'Edit record'

  function leave(text: string) {
    message.show(text)
    // Replaced, so that Back doesn't return to the form, or to a record that is gone.
    navigate(`/dogs/${dogId}`, { replace: true })
  }

  return (
    <>
      <EditHeader
        title={title}
        note={isGone || !dog ? undefined : note}
        backTo={dog ? `/dogs/${dog.id}` : '/dogs'}
        backLabel={`Back to ${dog?.name ?? 'the dogs'}`}
      />
      {isGone && <SeeDogs />}
      {!isGone && failed && <LoadError error={failed.error!} reload={failed.reload} />}
      {!isGone && data && dog && (
        <>
          {/* Nothing can be saved to a record while it is being deleted. */}
          <fieldset key={data.id} className="plain" disabled={deleting}>
            {children(data, {
              today: today.data!.today,
              dogName: dog.name,
              onSaving: setSaving,
              onSaved: () => leave(`${name} saved for ${dog.name}`),
            })}
          </fieldset>
          <DeleteRecord
            key={`delete-${data.id}`}
            path={`${path}/${data.id}`}
            what={`${noun} for ${dog.name}`}
            text={[`${name} for ${dog.name}, ${about(data)}.`, warning].filter(Boolean).join(' ')}
            paperwork={paperwork ?? null}
            disabled={saving}
            onDeleting={setDeleting}
            onDeleted={leave}
          />
        </>
      )}
    </>
  )
}

function DeleteRecord({
  path,
  what,
  text,
  paperwork,
  disabled,
  onDeleting,
  onDeleted,
}: {
  path: string
  what: string
  text: string
  paperwork: DocumentInfo | null
  disabled: boolean
  onDeleting(deleting: boolean): void
  onDeleted(text: string): void
}) {
  const submit = useSubmit(onDeleting)
  const message = useMessage()
  const [asking, setAsking] = useState(false)
  // Whether a try got no clear answer, so that it may have been deleted.
  const unsure = useRef(false)
  const deleted = `Deleted ${what}`

  // A file that other records have too stays with them, so there is nothing to choose.
  const others = paperwork ? paperwork.uses - 1 : 0
  const canChoose = paperwork !== null && others === 0

  function choose(files: 'keep' | 'delete') {
    setAsking(false)
    void submit.run(() => remove(files), () => onDeleted(deleted), { gone })
  }

  async function remove(files: 'keep' | 'delete') {
    try {
      await send('DELETE', files === 'delete' ? `${path}?paperwork=delete` : path)
      return
    } catch (error) {
      // Already gone, which is what was wanted.
      if (isMissing(error)) return
      if (!mayHaveHappened(error)) throw error
      unsure.current = true
    }
    try {
      await apiFetch(path)
    } catch (error) {
      if (isMissing(error)) return
      if (error instanceof SessionExpiredError) throw error
      throw new Error("Couldn't confirm it was deleted. Try again when you are back online.")
    }
    // The server may not be done with it yet, so this is all that can be said.
    throw new Error("Couldn't confirm it was deleted, and it is still here so far. Try again.")
  }

  /** The person has moved on, so how it went can only be said in a message. */
  function gone(error?: unknown) {
    if (error === undefined) message.show(deleted)
    else if (unsure.current) message.show(`Couldn't confirm ${what} was deleted`)
    else message.show(`${capital(what)} wasn't deleted`)
  }

  return (
    <div ref={submit.ref} className="form delete-record">
      <FormProblem submit={submit} />
      <button
        type="button"
        className="button danger"
        disabled={disabled || submit.blocked}
        onClick={() => setAsking(true)}
      >
        Delete record
      </button>
      {asking && canChoose && (
        <ConfirmDialog
          title="Delete its paperwork too?"
          text={`${text} It has a file, ${paperwork.original_name}.`}
          confirmLabel="Delete both"
          onConfirm={() => choose('delete')}
          other={{ label: 'Keep the paperwork', run: () => choose('keep') }}
          onCancel={() => setAsking(false)}
        />
      )}
      {asking && !canChoose && (
        <ConfirmDialog
          title="Delete this record?"
          text={
            others > 0
              ? `${text} Its paperwork stays on ${others} other ${others === 1 ? 'record' : 'records'}.`
              : text
          }
          confirmLabel="Delete"
          onConfirm={() => choose('keep')}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  )
}

/** Whether there is nothing at the address. One that can't be an id at all is refused with 422. */
function isMissing(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 422)
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
