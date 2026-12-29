import type { FormEvent } from 'react'

import { Field } from '../components/Field'
import { Rows } from '../components/Rows'
import { useMessage } from '../components/Message'
import type { Pet } from '../types'
import { addOnce, isUnresolved } from './addOnce'
import { saveOver, useEdits } from './edits'
import { CancelButton, FormProblem, sayAdded, useSubmit } from './useSubmit'

const FIELDS = ['name', 'species', 'color', 'sex', 'breed', 'birth_date', 'birth_date_is_estimate']

/** What a new pet's form is drafted under. */
export const NEW_PET = 'pet:new'

const valuesOf = (pet?: Pet) => ({
  name: pet?.name ?? '',
  species: pet?.species ?? 'dog',
  color: pet?.color ?? 'gray',
  sex: pet?.sex ?? '',
  breed: pet?.breed ?? '',
  birth_date: pet?.birth_date ?? '',
  birth_date_is_estimate: pet?.birth_date_is_estimate ?? false,
})

const toBody = (values: ReturnType<typeof valuesOf>) => ({
  ...values,
  birth_date: values.birth_date || null,
})

/** Adds a pet, or changes the one given. With `onCancel` there is a Cancel button too. */
export function PetForm({
  pet,
  inSettings = false,
  onSaved,
  onCancel,
}: {
  pet?: Pet
  /** Whether it is on the Settings screen, below the pets there are. */
  inSettings?: boolean
  onSaved(pet: Pet): void
  onCancel?(): void
}) {
  const { values, over, change, draft } = useEdits(
    pet ? `pet:${pet.id}` : NEW_PET,
    valuesOf(pet),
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
        const saved = await (pet
          ? saveOver<Pet>(`/pets/${pet.id}`, (now) => toBody(over(valuesOf(now))))
          : addOnce<Pet>('/pets', body, draft, taken))
        draft.clear()
        return saved
      },
      onSaved,
      pet ? {} : { gone: (error) => message.show(sayAdded(body.name, error, isUnresolved(draft, body.name))) },
    )
  }

  /** What to do when a pet by that name is there already. */
  function taken({ name }: Pet): string {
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
        <Field label="Breed (optional)" name="breed" error={errors.breed}>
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
        {pet ? 'Save' : 'Add pet'}
      </button>
      {onCancel && <CancelButton submit={submit} onCancel={cancel} />}
    </form>
  )
}
