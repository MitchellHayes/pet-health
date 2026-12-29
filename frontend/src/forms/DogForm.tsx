import type { FormEvent } from 'react'

import { Field } from '../components/Field'
import { Rows } from '../components/Rows'
import { useMessage } from '../components/Message'
import type { Dog } from '../types'
import { addOnce, isUnresolved } from './addOnce'
import { saveOver, useEdits } from './edits'
import { CancelButton, FormProblem, sayAdded, useSubmit } from './useSubmit'

const FIELDS = ['name', 'sex', 'breed', 'birth_date', 'birth_date_is_estimate']

/** What a new dog's form is drafted under. */
export const NEW_DOG = 'dog:new'

const valuesOf = (dog?: Dog) => ({
  name: dog?.name ?? '',
  sex: dog?.sex ?? '',
  breed: dog?.breed ?? '',
  birth_date: dog?.birth_date ?? '',
  birth_date_is_estimate: dog?.birth_date_is_estimate ?? false,
})

const toBody = (values: ReturnType<typeof valuesOf>) => ({
  ...values,
  birth_date: values.birth_date || null,
})

/** Adds a dog, or changes the one given. With `onCancel` there is a Cancel button too. */
export function DogForm({
  dog,
  inSettings = false,
  onSaved,
  onCancel,
}: {
  dog?: Dog
  /** Whether it is on the Settings screen, below the dogs there are. */
  inSettings?: boolean
  onSaved(dog: Dog): void
  onCancel?(): void
}) {
  const { values, over, change, draft } = useEdits(
    dog ? `dog:${dog.id}` : NEW_DOG,
    valuesOf(dog),
    [['birth_date', 'birth_date_is_estimate']],
  )
  const submit = useSubmit()
  const message = useMessage()
  const { errors } = submit

  function save(event: FormEvent) {
    event.preventDefault()
    const body = toBody(values)
    void submit.run(
      async () => {
        const saved = await (dog
          ? saveOver<Dog>(`/dogs/${dog.id}`, (now) => toBody(over(valuesOf(now))))
          : addOnce<Dog>('/dogs', body, draft, taken))
        draft.clear()
        return saved
      },
      onSaved,
      dog ? {} : { gone: (error) => message.show(sayAdded(body.name, error, isUnresolved(draft, body.name))) },
    )
  }

  /** What to do when a dog by that name is there already. */
  function taken({ name }: Dog): string {
    return `${name} has already been added. ${
      inSettings
        ? 'Edit it above, or use another name.'
        : 'You can add its vaccines and meds in Settings.'
    }`
  }

  function cancel() {
    draft.clear()
    onCancel?.()
  }

  return (
    <form ref={submit.ref} className={inSettings ? 'form' : 'form record'} noValidate onSubmit={save} onChange={submit.onChange}>
      <FormProblem submit={submit} fields={FIELDS} />
      <Rows>
        <Field label="Name" name="name" error={errors.name}>
          <input autoComplete="off" value={values.name} onChange={(e) => change({ name: e.target.value })} />
        </Field>
        <Field label="Sex" name="sex" error={errors.sex}>
          <select className="pick" value={values.sex} onChange={(e) => change({ sex: e.target.value })}>
            <option value="">Choose one</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </Field>
        <Field label="Breed" name="breed" error={errors.breed}>
          <input autoComplete="off" value={values.breed} onChange={(e) => change({ breed: e.target.value })} />
        </Field>
        <Field label="Birth date (if known)" name="birth_date" error={errors.birth_date}>
          <input
            type="date"
            value={values.birth_date}
            onChange={(e) => change({ birth_date: e.target.value })}
          />
        </Field>
        <Field
          label="The birth date is a guess"
          name="birth_date_is_estimate"
          error={errors.birth_date_is_estimate}
        >
          <input
            type="checkbox"
            checked={values.birth_date_is_estimate}
            onChange={(e) => change({ birth_date_is_estimate: e.target.checked })}
          />
        </Field>
      </Rows>
      <button type="submit" className="button" disabled={submit.blocked}>
        {dog ? 'Save' : 'Add dog'}
      </button>
      {onCancel && <CancelButton submit={submit} onCancel={cancel} />}
    </form>
  )
}
