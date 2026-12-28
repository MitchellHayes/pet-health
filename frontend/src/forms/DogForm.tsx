import type { FormEvent } from 'react'

import { send } from '../api'
import { Field } from '../components/Field'
import { useMessage } from '../components/Message'
import type { Dog } from '../types'
import { useAddOnce } from './useAddOnce'
import { useDraft } from './useDraft'
import { CancelButton, FormProblem, sayAdded, useSubmit } from './useSubmit'

const FIELDS = ['name', 'sex', 'breed', 'birth_date', 'birth_date_is_estimate']

/** What a new dog's form is drafted under. */
export const NEW_DOG = 'dog:new'

/** Adds a dog, or changes the one given. With `onCancel` there is a Cancel button too. */
export function DogForm({
  dog,
  onSaved,
  onCancel,
}: {
  dog?: Dog
  onSaved(dog: Dog): void
  onCancel?(): void
}) {
  const [values, setValues, draft] = useDraft(dog ? `dog:${dog.id}` : NEW_DOG, {
    name: dog?.name ?? '',
    sex: dog?.sex ?? '',
    breed: dog?.breed ?? '',
    birth_date: dog?.birth_date ?? '',
    birth_date_is_estimate: dog?.birth_date_is_estimate ?? false,
  })
  const change = (part: Partial<typeof values>) => setValues({ ...values, ...part })
  const submit = useSubmit()
  const once = useAddOnce<Dog>('/dogs')
  const message = useMessage()
  const { errors } = submit

  function save(event: FormEvent) {
    event.preventDefault()
    const body = { ...values, birth_date: values.birth_date || null }
    void submit.run(
      async () => {
        const saved = await (dog ? send<Dog>('PUT', `/dogs/${dog.id}`, body) : once.add(body))
        draft.clear()
        return saved
      },
      onSaved,
      dog ? {} : { gone: (error) => message.show(sayAdded(body.name, error, once.isUnresolved())) },
    )
  }

  function cancel() {
    draft.clear()
    onCancel?.()
  }

  return (
    <form ref={submit.ref} className="form" noValidate onSubmit={save} onChange={submit.onChange}>
      <FormProblem submit={submit} fields={FIELDS} />
      <Field label="Name" name="name" error={errors.name}>
        <input autoComplete="off" value={values.name} onChange={(e) => change({ name: e.target.value })} />
      </Field>
      <Field label="Sex" name="sex" error={errors.sex}>
        <select value={values.sex} onChange={(e) => change({ sex: e.target.value })}>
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
      <button type="submit" className="button large" disabled={submit.saving}>
        {dog ? 'Save' : 'Add dog'}
      </button>
      {onCancel && <CancelButton submit={submit} onCancel={cancel} />}
    </form>
  )
}
