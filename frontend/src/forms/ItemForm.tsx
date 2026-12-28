import {
  type FormEvent,
  type KeyboardEvent,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import { Link } from 'react-router'

import { send } from '../api'
import { Field } from '../components/Field'
import type { CareItem, Kind } from '../types'
import { useDraft } from './useDraft'
import { CancelButton, FormProblem, numberOrText, useSubmit } from './useSubmit'

/** Everything a PUT of an item replaces, as it is saved now. */
export function itemBody(item: CareItem) {
  const { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active } = item
  return { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active }
}

/** What a screen can ask an item form before leaving it. */
export type ItemFormHandle = {
  /** What was typed and not saved, with the name so far. Null if there is nothing to lose. */
  unsaved(): { name: string } | null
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
  reloadItems,
  onSaved,
  onCancel,
  ref,
}: {
  dogId: number
  item?: CareItem
  kind?: Kind
  short?: boolean
  /**
   * Loads the list that the new item would be in. With it, an item that may have been added
   * without an answer is looked for there, rather than added again.
   */
  reloadItems?(): Promise<CareItem[] | undefined>
  onSaved(item: CareItem): void
  onCancel?(): void
  ref?: Ref<ItemFormHandle>
}) {
  const [initial] = useState({
    kind: item?.kind ?? fixedKind ?? 'shot',
    name: item?.name ?? '',
    isRabies: item?.is_rabies ?? false,
    every: String(item?.repeat_every ?? ''),
    unit: item?.repeat_unit ?? '',
    due: item?.initial_next_due ?? '',
  })
  const [typed, setTyped, draft] = useDraft(
    item ? `item:${item.id}` : `item:new:${dogId}:${fixedKind ?? 'any'}`,
    initial,
  )
  const { kind, name } = typed
  const change = (part: Partial<typeof typed>) => setTyped({ ...typed, ...part })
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

  // What saving would send, apart from what the form has no control for.
  const toValues = (from: typeof typed) => ({
    name: from.name,
    initial_next_due: latest ? item!.initial_next_due : from.due || null,
    repeat_every: from.kind === 'med' ? numberOrText(from.every) : null,
    repeat_unit: from.kind === 'med' ? from.unit || null : null,
    is_rabies: from.kind === 'shot' && from.isRabies,
  })
  const values = toValues(typed)
  // As the item was before anything was typed, even if it has been reloaded since.
  const [start] = useState(() => toValues(initial))
  const element = useRef<HTMLElement | null>(null)

  useImperativeHandle(ref, () => ({
    unsaved() {
      const changed =
        (Object.keys(start) as (keyof typeof start)[]).some((key) => values[key] !== start[key]) ||
        // A date typed partway has no value yet.
        [...(element.current?.querySelectorAll('input') ?? [])].some((i) => i.validity.badInput)
      return changed ? { name: name.trim() } : null
    },
  }))

  // Until the caller replaces the form, another tap must not add the item again.
  const saved = useRef(false)
  // Whether an earlier try may have added it without that showing in the list yet.
  const unsure = useRef(false)

  /** Looks in the list for the item. Gives what to tell the person, or null if it isn't there. */
  async function look(): Promise<string | null> {
    const items = await reloadItems!()
    unsure.current = items === undefined
    if (!items) return "Couldn't confirm it was added. Try again when you are back online."
    const same = (other: CareItem) =>
      other.active &&
      other.dog_id === dogId &&
      other.kind === kind &&
      other.name.toLowerCase() === name.trim().toLowerCase()
    return items.some(same) ? `${name.trim()} is in the list above now. Choose it there.` : null
  }

  function save(event: FormEvent | KeyboardEvent) {
    event.preventDefault()
    if (saved.current) return
    const body = { ...values, active: item?.active ?? true }
    void submit.run(
      async () => {
        if (unsure.current) {
          const found = await look()
          if (found) throw new Error(found)
        }
        const result = await (item
          ? send<CareItem>('PUT', `/care-items/${item.id}`, body)
          : send<CareItem>('POST', '/care-items', { ...body, dog_id: dogId, kind }))
        saved.current = true
        draft.clear()
        return result
      },
      onSaved,
      {
        unclear:
          reloadItems &&
          (async () =>
            (await look()) ?? "Couldn't confirm it was added, and it isn't in the list. Try again."),
      },
    )
  }

  function cancel() {
    draft.clear()
    onCancel?.()
  }

  const Wrapper = short ? 'div' : 'form'
  return (
    <Wrapper
      ref={(node: HTMLElement | null) => {
        element.current = node
        submit.ref(node)
      }}
      className="form"
      onChange={(event: FormEvent) => {
        submit.onChange(event)
        // The server's complaint about one repeat field is about the pair, and only a med's.
        const changed = (event.target as HTMLInputElement).name
        if (['repeat_every', 'repeat_unit', 'kind'].includes(changed)) {
          submit.clear('repeat_every', 'repeat_unit')
        }
      }}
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
                onChange={() => change({ kind: value })}
              />
              {value === 'shot' ? 'Shot' : 'Med'}
            </label>
          ))}
        </fieldset>
      )}
      <Field label="Name" name="name" error={errors.name}>
        <input autoComplete="off" value={name} onChange={(e) => change({ name: e.target.value })} />
      </Field>
      {kind === 'shot' ? (
        <Field label="This is the rabies shot" name="is_rabies" error={errors.is_rabies}>
          <input
            type="checkbox"
            checked={typed.isRabies}
            onChange={(e) => change({ isRabies: e.target.checked })}
          />
        </Field>
      ) : (
        <div className="pair">
          <Field label="Repeats every" name="repeat_every" error={errors.repeat_every}>
            <input
              inputMode="numeric"
              value={typed.every}
              onChange={(e) => change({ every: e.target.value })}
            />
          </Field>
          <Field label="Unit" name="repeat_unit" error={errors.repeat_unit}>
            <select value={typed.unit} onChange={(e) => change({ unit: e.target.value })}>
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
          <input type="date" value={typed.due} onChange={(e) => change({ due: e.target.value })} />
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
      {onCancel && <CancelButton submit={submit} onCancel={cancel} />}
    </Wrapper>
  )
}
