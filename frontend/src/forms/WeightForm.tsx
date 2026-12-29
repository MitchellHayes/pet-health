import type { FormEvent } from 'react'

import { Field } from '../components/Field'
import { Rows } from '../components/Rows'
import type { Weight } from '../types'
import { lastTime } from '../weights'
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
    record: weight,
    valuesOf: (from) => ({ weight_lb: String(from?.weight_lb ?? '') }),
    path: '/weights',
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
    form.save(
      (values, day, now) => ({
        weighed_on: day,
        weight_lb: numberOrText(values.weight_lb),
        ...(now ? {} : { dog_id: dogId }),
      }),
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
      <div className="weight-entry">
        <Field label="Weight in pounds" name="weight_lb" error={errors.weight_lb} large>
          <input
            inputMode="decimal"
            autoComplete="off"
            value={values.weight_lb}
            onChange={(e) => change({ weight_lb: e.target.value })}
          />
        </Field>
        {form.records && <p className="muted">{lastTime(form.records, today)}</p>}
      </div>
      <Rows>
        <Field label="Date" name="weighed_on" error={errors.weighed_on} today={today}>
          <input type="date" value={day} onChange={(e) => form.setDay(e.target.value)} />
        </Field>
      </Rows>
      <AlreadyLogged day={day} count={form.sameDay.length} />
      <button type="submit" className="button" disabled={submit.blocked}>
        {weight ? 'Save' : 'Save weight'}
      </button>
    </form>
  )
}
