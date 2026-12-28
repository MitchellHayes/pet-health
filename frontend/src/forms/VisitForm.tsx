import type { FormEvent } from 'react'

import { send } from '../api'
import { Field } from '../components/Field'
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
  onSaved(visit: Visit): void
  dogName?: string
  onSaving?(saving: boolean): void
}) {
  const form = useRecordForm<Visit, { clinic: string; reason: string; notes: string }>({
    draftKey: visit ? `visit:${visit.id}` : 'new:visit',
    initial: {
      clinic: visit ? (visit.clinic ?? '') : (lastClinic.get() ?? ''),
      reason: visit?.reason ?? '',
      notes: visit?.notes ?? '',
    },
    savedDay: visit?.visited_on,
    today,
    what: { name: 'Visit', dogName },
    list: `/visits?dog_id=${dogId}`,
    dayOf: (each) => each.visited_on,
    onSaving,
  })
  const { submit, values, change, day } = form
  const { errors } = submit

  function save(event: FormEvent) {
    event.preventDefault()
    if (!submit.validate(missingDay('visited_on', day))) return
    const body = { visited_on: day, ...values }
    form.save(async () => {
      if (visit) return send<Visit>('PUT', `/visits/${visit.id}`, body)
      const added = await send<Visit>('POST', '/visits', { ...body, dog_id: dogId })
      if (added.clinic) lastClinic.set(added.clinic)
      return added
    }, onSaved)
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
      <Field label="Date" name="visited_on" error={errors.visited_on}>
        <input type="date" value={day} onChange={(e) => form.setDay(e.target.value)} />
      </Field>
      <AlreadyLogged day={day} count={form.sameDay.length} />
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
      <Field label="Notes" name="notes" error={errors.notes}>
        <textarea rows={3} value={values.notes} onChange={(e) => change({ notes: e.target.value })} />
      </Field>
      <button type="submit" className="button large" disabled={submit.saving}>
        {visit ? 'Save' : 'Save visit'}
      </button>
    </form>
  )
}
