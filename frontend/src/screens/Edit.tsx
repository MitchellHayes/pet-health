import { type ReactNode, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'

import { ConfirmDialog } from '../components/ConfirmDialog'
import { EditHeader } from '../components/FormHeader'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { longDay } from '../dates'
import { deleteOnce, isMissing } from '../forms/deleteOnce'
import { EventForm } from '../forms/EventForm'
import { cameFrom } from '../forms/openedFrom'
import { FormProblem, useSubmit } from '../forms/useSubmit'
import { VisitForm } from '../forms/VisitForm'
import { WeightForm } from '../forms/WeightForm'
import type { CareEvent, CareItem, DocumentInfo, Today, Visit, Weight } from '../types'
import { useLoad } from '../useLoad'
import { who } from '../words'
import { SeePets } from './Missing'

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
      petId={item.data?.pet_id}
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
      petId={visit.data?.pet_id}
      paperwork={visit.data?.document}
      about={(data) => longDay(data.visited_on)}
    >
      {(data, form) => <VisitForm petId={data.pet_id} visit={data} {...form} />}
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
      petId={weight.data?.pet_id}
      about={(data) => `${data.weight_lb} lb, ${longDay(data.weighed_on)}`}
    >
      {(data, form) => <WeightForm petId={data.pet_id} weight={data} {...form} />}
    </EditScreen>
  )
}

type Loading<T> = ReturnType<typeof useLoad<T>>

/** What every form here is given besides its record. */
type FormProps = {
  today: string
  petName: string
  onSaving(saving: boolean): void
  onSaved(): void
}

/** A record's form, and a way to delete it. The record is read again each time this opens. */
function EditScreen<T extends { id: number }>({
  path,
  record,
  other,
  name,
  petId,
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
  petId?: number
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
  // The full history, or the pet's page.
  const from = cameFrom(useLocation().state)
  const message = useMessage()
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const pet = today.data?.pets.find((each) => each.id === petId)
  const isGone = isMissing(record.error)
  const failed = [record, other, today].find((each) => each?.error)
  const { data } = record
  // An item's name is its own, but a visit or weight is a plain word.
  const noun = other ? name : name.toLowerCase()
  const title = isGone
    ? 'That record no longer exists'
    : pet
      ? `Edit ${noun} for ${pet.name}`
      : 'Edit record'

  function leave(text: string) {
    message.show(text)
    // Replaced, so that Back doesn't return to the form, or to a record that is gone.
    navigate(from?.to ?? `/pets/${petId}`, { replace: true, state: from?.state })
  }

  return (
    <>
      <EditHeader
        title={title}
        note={isGone || !pet ? undefined : note}
        backTo={from?.to ?? (pet ? `/pets/${pet.id}` : '/pets')}
        backState={from?.state}
        backLabel={from ? 'Back to the history' : `Back to ${pet?.name ?? 'the pets'}`}
      />
      {isGone && <SeePets />}
      {!isGone && failed && <LoadError error={failed.error!} reload={failed.reload} />}
      {!isGone && data && pet && (
        <>
          {/* Nothing can be saved to a record while it is being deleted. */}
          <fieldset key={data.id} className="plain" disabled={deleting}>
            {children(data, {
              today: today.data!.today,
              petName: pet.name,
              onSaving: setSaving,
              onSaved: () => leave(`${name} saved for ${pet.name}`),
            })}
          </fieldset>
          <DeleteRecord
            key={`delete-${data.id}`}
            path={`${path}/${data.id}`}
            what={`${noun} for ${pet.name}`}
            text={[`${name} for ${pet.name}, ${about(data)}.`, warning].filter(Boolean).join(' ')}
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

  const remove = (files: 'keep' | 'delete') =>
    deleteOnce(path, files === 'delete' ? '?paperwork=delete' : '', () => (unsure.current = true))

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

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
