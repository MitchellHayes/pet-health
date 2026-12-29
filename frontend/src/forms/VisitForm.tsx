import { type FormEvent, useState } from 'react'

import { Attach, fileOf, type FileValues } from '../components/Attach'
import { Field } from '../components/Field'
import { Rows } from '../components/Rows'
import { lastClinic } from '../storage'
import type { Visit } from '../types'
import { AlreadyLogged, missingDay, useRecordForm } from './useRecordForm'
import { FormProblem } from './useSubmit'

const FIELDS = ['visited_on', 'clinic', 'reason', 'notes']

/** Adds a visit to the vet, or changes the one given. */
export function VisitForm({
  dogId,
  visit,
  today,
  onSaved,
  dogName,
  onSaving,
}: {
  dogId: number
  visit?: Visit
  today: string
  /** `uploaded` says whether its file was uploaded by this form. */
  onSaved(visit: Visit, uploaded: boolean): void
  dogName?: string
  onSaving?(saving: boolean): void
}) {
  const form = useRecordForm<Visit, { clinic: string; reason: string; notes: string } & FileValues>({
    draftKey: visit ? `visit:${visit.id}` : 'new:visit',
    record: visit,
    valuesOf: (from) => ({
      clinic: from ? (from.clinic ?? '') : (lastClinic.get() ?? ''),
      reason: from?.reason ?? '',
      notes: from?.notes ?? '',
      ...fileOf(from),
    }),
    path: '/visits',
    today,
    what: { name: 'Visit', dogName },
    list: `/visits?dog_id=${dogId}`,
    dayOf: (each) => each.visited_on,
    onSaving,
  })
  const { submit, values, change, day } = form
  const { errors } = submit
  const [uploading, setUploading] = useState(false)

  function save(event: FormEvent) {
    event.preventDefault()
    if (uploading) return
    if (!submit.validate(missingDay('visited_on', day))) return
    form.save(
      ({ clinic, reason, notes, document }, day, now) => ({
        visited_on: day,
        clinic,
        reason,
        notes,
        document_id: document?.id ?? null,
        ...(now ? {} : { dog_id: dogId }),
      }),
      (saved) => onSaved(saved, values.uploaded),
    )
  }

  return (
    <form
      ref={submit.ref}
      className="form record"
      noValidate
      onSubmit={save}
      onChange={submit.onChange}
    >
      <FormProblem submit={submit} fields={FIELDS} />
      <Rows>
        <Field label="Date" name="visited_on" error={errors.visited_on} today={today}>
          <input type="date" value={day} onChange={(e) => form.setDay(e.target.value)} />
        </Field>
        <Field label="Clinic" name="clinic" error={errors.clinic}>
          <input
            autoComplete="off"
            value={values.clinic}
            onChange={(e) => change({ clinic: e.target.value })}
          />
        </Field>
        <Field label="Reason" name="reason" error={errors.reason}>
          <input
            autoComplete="off"
            value={values.reason}
            onChange={(e) => change({ reason: e.target.value })}
          />
        </Field>
      </Rows>
      <AlreadyLogged day={day} count={form.sameDay.length} />
      <Attach dogId={dogId} value={values} onChange={change} onBusy={setUploading} />
      <Rows>
        <Field label="Notes" name="notes" error={errors.notes}>
          <textarea rows={3} value={values.notes} onChange={(e) => change({ notes: e.target.value })} />
        </Field>
      </Rows>
      <button type="submit" className="button" disabled={submit.blocked || uploading}>
        {visit ? 'Save' : 'Save visit'}
      </button>
    </form>
  )
}
