import {
  type FormEvent,
  type KeyboardEvent,
  type Ref,
  useId,
  useImperativeHandle,
  useRef,
} from 'react'
import { Link } from 'react-router'

import { Field } from '../components/Field'
import { Rows } from '../components/Rows'
import { useMessage } from '../components/Message'
import type { CareItem, Kind } from '../types'
import { addOnce, isUnresolved } from './addOnce'
import { useDueDateFocus } from './dueDate'
import { saveOver, useEdits, useFirst } from './edits'
import { CancelButton, FormProblem, numberOrText, sayAdded, useSubmit } from './useSubmit'

/** Everything a PUT of an item replaces, as it is saved now. */
export function itemBody(item: CareItem) {
  const { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active } = item
  return { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active }
}

const valuesOf = (item?: CareItem, kind?: Kind) => ({
  kind: item?.kind ?? kind ?? 'shot',
  name: item?.name ?? '',
  isRabies: item?.is_rabies ?? false,
  every: String(item?.repeat_every ?? ''),
  unit: item?.repeat_unit ?? '',
  due: item?.initial_next_due ?? '',
  // Only asked about a new one. After that, its records say.
  given: '',
})

/** What saving sends, apart from what the form has no control for. */
const toBody = ({ kind, name, isRabies, every, unit, due }: ReturnType<typeof valuesOf>) => ({
  name,
  initial_next_due: due || null,
  repeat_every: kind === 'med' ? numberOrText(every) : null,
  repeat_unit: kind === 'med' ? unit || null : null,
  is_rabies: kind === 'shot' && isRabies,
})

/** What a new item's form is drafted under. Without a kind, the form asks for it. */
export const newItemKey = (dogId: number, kind?: Kind) => `item:new:${dogId}:${kind ?? 'any'}`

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
  inSettings = false,
  onSaving,
  onSaved,
  onCancel,
  ref,
}: {
  dogId: number
  item?: CareItem
  kind?: Kind
  short?: boolean
  /** Whether it is on the Settings screen, below the dog's items. */
  inSettings?: boolean
  /** Hears when a save starts and ends. */
  onSaving?(saving: boolean): void
  onSaved(item: CareItem): void
  onCancel?(): void
  ref?: Ref<ItemFormHandle>
}) {
  const first = useFirst(valuesOf(item, fixedKind))
  const saved = item ? valuesOf(item) : first
  const { values: typed, over, change, draft } = useEdits(
    item ? `item:${item.id}` : newItemKey(dogId, fixedKind),
    saved,
    [['every', 'unit']],
  )
  const { kind, name } = typed
  const submit = useSubmit(onSaving)
  const { errors } = submit

  // Once it has been given, the due date comes from that, and this one isn't asked for.
  const latest = item?.latest_events[0]
  const asksDue = !short && !latest
  const asksGiven = !short && !item
  const fields = [
    'name',
    ...(kind === 'shot' ? ['is_rabies'] : ['repeat_every', 'repeat_unit']),
    ...(asksGiven ? ['last_given_on'] : []),
    ...(asksDue ? ['initial_next_due'] : []),
  ]

  const dueField = useDueDateFocus()
  const givenHint = useId()
  const dueHint = useId()
  const values = toBody(typed)
  const element = useRef<HTMLElement | null>(null)

  useImperativeHandle(ref, () => ({
    unsaved() {
      const start = toBody(saved)
      const changed =
        (Object.keys(start) as (keyof typeof start)[]).some((key) => values[key] !== start[key]) ||
        typed.given !== '' ||
        // A date typed partway has no value yet.
        [...(element.current?.querySelectorAll('input') ?? [])].some((i) => i.validity.badInput)
      return changed ? { name: name.trim() } : null
    },
  }))

  // Until the caller replaces the form, another tap must not add the item again.
  const done = useRef(false)
  const message = useMessage()

  function save(event: FormEvent | KeyboardEvent) {
    event.preventDefault()
    if (done.current) return
    void submit.run(
      async () => {
        const result = await (item
          ? saveOver<CareItem>(`/care-items/${item.id}`, (now) => ({
              ...toBody(over(valuesOf(now))),
              active: now.active,
            }))
          : addOnce<CareItem>(
              `/care-items?dog_id=${dogId}`,
              {
                ...values,
                active: true,
                dog_id: dogId,
                kind,
                ...(typed.given && { last_given_on: typed.given }),
              },
              draft,
              taken,
            ))
        done.current = true
        draft.clear()
        return result
      },
      onSaved,
      item ? {} : { gone: (error) => message.show(sayAdded(name, error, isUnresolved(draft, name))) },
    )
  }

  /** What to do when the dog has one by that name already. Only Add can say when it was given. */
  function taken({ name, active }: CareItem): string {
    if (!active) {
      return `${name} is no longer tracked. ${
        inSettings ? 'Track it again under Not tracked.' : 'You can track it again in Settings.'
      }${typed.given && ' Then log when it was given under Add.'}`
    }
    return `${name} is already in the list. ${
      short
        ? 'Choose it above.'
        : typed.given
          ? 'To save when it was given, log it under Add.'
          : inSettings
            ? 'Change it there, or use another name.'
            : 'You can change it in Settings.'
    }`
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
      className={item ? 'form record' : 'form'}
      onChange={(event: FormEvent) => {
        submit.onChange(event)
        // The server's complaint about one repeat field is about the pair, and only a med's.
        const changed = (event.target as HTMLInputElement).name
        if (['repeat_every', 'repeat_unit', 'kind'].includes(changed)) {
          submit.clear('repeat_every', 'repeat_unit')
        }
        // That the next due date has to be later is about both dates.
        if (changed === 'last_given_on') submit.clear('initial_next_due')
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
          <div className="segments">
            {(['shot', 'med'] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="kind"
                  checked={kind === value}
                  onChange={() => change({ kind: value })}
                />
                {value === 'shot' ? 'Vaccine' : 'Med'}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Rows>
        <Field label="Name" name="name" error={errors.name}>
          <input autoComplete="off" value={name} onChange={(e) => change({ name: e.target.value })} />
        </Field>
        {kind === 'shot' ? (
          <Field label="This is the rabies vaccine" name="is_rabies" error={errors.is_rabies}>
            <input
              type="checkbox"
              checked={typed.isRabies}
              onChange={(e) => change({ isRabies: e.target.checked })}
            />
          </Field>
        ) : (
          <>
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
          </>
        )}
        {asksDue && (
          <>
            {asksGiven && (
              <Field
                label="Last given"
                name="last_given_on"
                error={errors.last_given_on}
                describedBy={givenHint}
              >
                <input
                  type="date"
                  value={typed.given}
                  onChange={(e) => change({ given: e.target.value })}
                />
              </Field>
            )}
            <Field
              label="Next due"
              name="initial_next_due"
              error={errors.initial_next_due}
              describedBy={dueHint}
            >
              <input
                ref={dueField}
                type="date"
                value={typed.due}
                onChange={(e) => change({ due: e.target.value })}
              />
            </Field>
          </>
        )}
      </Rows>
      {asksDue && (
        <div className="hint under-rows">
          {asksGiven && <p id={givenHint}>Leave Last given blank if it was never given.</p>}
          <p id={dueHint}>
            {kind === 'shot'
              ? 'Copy the due date from the paperwork. If none is printed, leave it blank and ask the vet.'
              : "Leave Next due blank if you don't know it."}
          </p>
        </div>
      )}
      {!short && latest && (
        <p className="hint under-rows">
          The due date comes from the <Link to={`/events/${latest.id}`}>latest record</Link>
        </p>
      )}
      <button
        type={short ? 'button' : 'submit'}
        className={short ? 'button secondary' : 'button'}
        disabled={submit.blocked}
        onClick={short ? save : undefined}
      >
        {item ? 'Save' : kind === 'shot' ? 'Add vaccine' : 'Add med'}
      </button>
      {onCancel && <CancelButton submit={submit} onCancel={cancel} />}
    </Wrapper>
  )
}
