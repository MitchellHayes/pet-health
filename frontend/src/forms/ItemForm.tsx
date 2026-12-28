import { type FormEvent, type KeyboardEvent, useState } from 'react'
import { Link } from 'react-router'

import { send } from '../api'
import { Field } from '../components/Field'
import type { CareItem, Kind } from '../types'
import { FormProblem, useSubmit } from './useSubmit'

/** Everything a PUT of an item replaces, as it is saved now. */
export function itemBody(item: CareItem) {
  const { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active } = item
  return { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active }
}

/** An empty box is no repeat. Anything that isn't a number is for the server to refuse. */
function repeatValue(text: string): number | string | null {
  if (text.trim() === '') return null
  return Number.isFinite(Number(text)) ? Number(text) : text
}

/**
 * Adds a shot or med to a dog, or changes the one given. `short` asks only for what the Add
 * screen needs. It is then not a `<form>`, so that it can sit inside that screen's own.
 */
export function ItemForm({
  dogId,
  item,
  kind: fixedKind,
  short = false,
  onSaved,
}: {
  dogId: number
  item?: CareItem
  kind?: Kind
  short?: boolean
  onSaved(item: CareItem): void
}) {
  const [chosenKind, setKind] = useState<Kind>('shot')
  const kind = item?.kind ?? fixedKind ?? chosenKind
  const [name, setName] = useState(item?.name ?? '')
  const [isRabies, setIsRabies] = useState(item?.is_rabies ?? false)
  const [every, setEvery] = useState(String(item?.repeat_every ?? ''))
  const [unit, setUnit] = useState<string>(item?.repeat_unit ?? '')
  const [due, setDue] = useState(item?.initial_next_due ?? '')
  const submit = useSubmit()
  const { errors } = submit

  // Once it has been given, the due date comes from that, and this one is kept as it was.
  const latest = item?.latest_events[0]
  const asksDue = !short && !latest
  const fields = [
    'name',
    ...(kind === 'shot' ? ['is_rabies'] : ['repeat_every', 'repeat_unit']),
    ...(asksDue ? ['initial_next_due'] : []),
  ]

  function save(event: FormEvent | KeyboardEvent) {
    event.preventDefault()
    const body = {
      name,
      initial_next_due: due || null,
      repeat_every: kind === 'med' ? repeatValue(every) : null,
      repeat_unit: kind === 'med' ? unit || null : null,
      is_rabies: kind === 'shot' && isRabies,
      active: item?.active ?? true,
    }
    void submit.run(
      () =>
        item
          ? send<CareItem>('PUT', `/care-items/${item.id}`, body)
          : send<CareItem>('POST', '/care-items', { ...body, dog_id: dogId, kind }),
      onSaved,
    )
  }

  const Wrapper = short ? 'div' : 'form'
  return (
    <Wrapper
      ref={submit.ref}
      className="form"
      onChange={submit.onChange}
      {...(short
        ? {
            onKeyDown(event: KeyboardEvent) {
              if (event.key === 'Enter' && event.target instanceof HTMLInputElement) save(event)
            },
          }
        : { noValidate: true, onSubmit: save })}
    >
      <FormProblem submit={submit} fields={fields} />
      {!item && !fixedKind && (
        <fieldset className="choices">
          <legend>Kind</legend>
          {(['shot', 'med'] as const).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="kind"
                checked={kind === value}
                onChange={() => setKind(value)}
              />
              {value === 'shot' ? 'Shot' : 'Med'}
            </label>
          ))}
        </fieldset>
      )}
      <Field label="Name" name="name" error={errors.name}>
        <input autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {kind === 'shot' ? (
        <Field label="This is the rabies shot" name="is_rabies" error={errors.is_rabies}>
          <input type="checkbox" checked={isRabies} onChange={(e) => setIsRabies(e.target.checked)} />
        </Field>
      ) : (
        <div className="pair">
          <Field label="Repeats every" name="repeat_every" error={errors.repeat_every}>
            <input inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} />
          </Field>
          <Field label="Unit" name="repeat_unit" error={errors.repeat_unit}>
            <select value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">No repeat</option>
              <option value="day">Days</option>
              <option value="week">Weeks</option>
              <option value="month">Months</option>
              <option value="year">Years</option>
            </select>
          </Field>
        </div>
      )}
      {asksDue && (
        <Field
          label="Next due"
          name="initial_next_due"
          error={errors.initial_next_due}
          hint={
            kind === 'shot'
              ? 'Copy the due date from the paperwork. If none is printed, leave it blank and ask the vet.'
              : "Leave it blank if you don't know it."
          }
        >
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
      )}
      {!short && latest && (
        <p>
          The due date comes from the <Link to={`/events/${latest.id}`}>latest record</Link>
        </p>
      )}
      <button
        type={short ? 'button' : 'submit'}
        className="button large"
        disabled={submit.saving}
        onClick={short ? save : undefined}
      >
        {item ? 'Save' : `Add ${kind}`}
      </button>
    </Wrapper>
  )
}
