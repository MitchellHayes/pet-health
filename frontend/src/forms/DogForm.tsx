import { type FormEvent, useState } from 'react'

import { send } from '../api'
import { Field } from '../components/Field'
import type { Dog } from '../types'
import { CancelButton, FormProblem, useSubmit } from './useSubmit'

const FIELDS = ['name', 'sex', 'breed', 'birth_date', 'birth_date_is_estimate']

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
  const [name, setName] = useState(dog?.name ?? '')
  const [sex, setSex] = useState<string>(dog?.sex ?? '')
  const [breed, setBreed] = useState(dog?.breed ?? '')
  const [birthDate, setBirthDate] = useState(dog?.birth_date ?? '')
  const [isEstimate, setIsEstimate] = useState(dog?.birth_date_is_estimate ?? false)
  const submit = useSubmit()
  const { errors } = submit

  function save(event: FormEvent) {
    event.preventDefault()
    const body = {
      name,
      sex,
      breed,
      birth_date: birthDate || null,
      birth_date_is_estimate: isEstimate,
    }
    void submit.run(
      () => (dog ? send<Dog>('PUT', `/dogs/${dog.id}`, body) : send<Dog>('POST', '/dogs', body)),
      onSaved,
    )
  }

  return (
    <form ref={submit.ref} className="form" noValidate onSubmit={save} onChange={submit.onChange}>
      <FormProblem submit={submit} fields={FIELDS} />
      <Field label="Name" name="name" error={errors.name}>
        <input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Sex" name="sex" error={errors.sex}>
        <select value={sex} onChange={(e) => setSex(e.target.value)}>
          <option value="">Choose one</option>
          <option value="female">Female</option>
          <option value="male">Male</option>
        </select>
      </Field>
      <Field label="Breed" name="breed" error={errors.breed}>
        <input autoComplete="off" value={breed} onChange={(e) => setBreed(e.target.value)} />
      </Field>
      <Field label="Birth date (if known)" name="birth_date" error={errors.birth_date}>
        <input type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
      </Field>
      <Field
        label="The birth date is a guess"
        name="birth_date_is_estimate"
        error={errors.birth_date_is_estimate}
      >
        <input
          type="checkbox"
          checked={isEstimate}
          onChange={(e) => setIsEstimate(e.target.checked)}
        />
      </Field>
      <button type="submit" className="button large" disabled={submit.saving}>
        {dog ? 'Save' : 'Add dog'}
      </button>
      {onCancel && <CancelButton submit={submit} onCancel={onCancel} />}
    </form>
  )
}
