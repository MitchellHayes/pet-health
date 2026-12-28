import type { FormEvent } from 'react'

import { send } from '../api'
import { Field } from '../components/Field'
import type { Weight } from '../types'
import { AlreadyLogged, missingDay, useRecordForm } from './useRecordForm'
import { FormProblem, numberOrText } from './useSubmit'

const FIELDS = ['weight_lb', 'weighed_on']

/** Adds a weight, or changes the one given. */
export function WeightForm({
  dogId,
  weight,
  today,
  onSaved,
  dogName,
  onSaving,
}: {
  dogId: number
  weight?: Weight
  today: string
  onSaved(weight: Weight): void
  dogName?: string
  onSaving?(saving: boolean): void
}) {
  const form = useRecordForm<Weight, { weight_lb: string }>({
    draftKey: weight ? `weight:${weight.id}` : 'new:weight',
    initial: { weight_lb: String(weight?.weight_lb ?? '') },
    savedDay: weight?.weighed_on,
    today,
    what: { name: 'Weight', dogName },
    list: `/weights?dog_id=${dogId}`,
    dayOf: (each) => each.weighed_on,
    onSaving,
  })
  const { submit, values, change, day } = form
  const { errors } = submit

  function save(event: FormEvent) {
    event.preventDefault()
    if (!submit.validate(missingDay('weighed_on', day))) return
    const body = { weighed_on: day, weight_lb: numberOrText(values.weight_lb) }
    form.save(
      () =>
        weight
          ? send<Weight>('PUT', `/weights/${weight.id}`, body)
          : send<Weight>('POST', '/weights', { ...body, dog_id: dogId }),
      onSaved,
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
      <div className="pair">
        <Field label="Weight (lb)" name="weight_lb" error={errors.weight_lb}>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={values.weight_lb}
            onChange={(e) => change({ weight_lb: e.target.value })}
          />
        </Field>
        <Field label="Date" name="weighed_on" error={errors.weighed_on}>
          <input type="date" value={day} onChange={(e) => form.setDay(e.target.value)} />
        </Field>
      </div>
      <AlreadyLogged day={day} count={form.sameDay.length} />
      <button type="submit" className="button large" disabled={submit.saving}>
        {weight ? 'Save' : 'Save weight'}
      </button>
    </form>
  )
}
