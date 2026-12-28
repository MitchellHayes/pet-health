import { type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'

import { send } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Field } from '../components/Field'
import { lastClinic } from '../storage'
import type { CareEvent, CareItem, Kind } from '../types'
import { useLoad } from '../useLoad'
import { repeatText } from '../words'
import { AlreadyLogged, missingDay, useRecordForm } from './useRecordForm'
import { FormProblem } from './useSubmit'

const SHOT_HINT =
  'Copy the due date from the paperwork. If none is printed, leave it blank and ask the vet.'

/** The fields that wait under More details, by kind. */
const DETAILS: Record<Kind, string[]> = {
  shot: ['product', 'lot_number', 'duration_label', 'notes'],
  med: ['product', 'notes'],
}

/**
 * Logs a shot or dose of the item, or changes the event given. The Add screen puts its list to
 * pick the item from inside the form with `picker`; until one is picked, `kind` says which it is.
 */
export function EventForm({
  item,
  event,
  today,
  onSaved,
  kind: pickedKind = 'shot',
  picker,
  dogName,
}: {
  item: CareItem | null
  event?: CareEvent
  today: string
  onSaved(event: CareEvent): void
  kind?: Kind
  picker?(error: string | undefined): ReactNode
  dogName?: string
}) {
  const kind = item?.kind ?? pickedKind
  const form = useRecordForm<CareEvent, Record<TextField, string> & { next_due: string | null }>({
    draftKey: event ? `event:${event.id}` : `new:${kind}`,
    initial: {
      // Null until it is edited, so that a suggestion can still fill it.
      next_due: event ? (event.next_due_as_printed ?? '') : null,
      product: event?.product ?? '',
      lot_number: event?.lot_number ?? '',
      tag_number: event?.tag_number ?? '',
      duration_label: event?.duration_label ?? '',
      clinic: event ? (event.clinic ?? '') : (lastClinic.get() ?? ''),
      notes: event?.notes ?? '',
    },
    savedDay: event?.given_on,
    today,
    what: { name: item?.name ?? '', dogName },
    list: item && `/care-events?care_item_id=${item.id}`,
    dayOf: (each) => each.given_on,
  })
  const { submit, values, change, day } = form
  const { errors } = submit

  const repeat =
    item?.kind === 'med' && item.repeat_every && item.repeat_unit
      ? repeatText(item.repeat_every, item.repeat_unit).toLowerCase()
      : null
  const suggestion = useLoad<{ next_due: string | null }>(
    repeat && values.next_due === null && day
      ? `/care-items/${item!.id}/suggested-next-due?given_on=${day}`
      : null,
  )
  const suggested = suggestion.data?.next_due ?? null
  const due = values.next_due ?? suggested ?? ''
  const waiting = repeat && values.next_due === null && day && !suggestion.data && !suggestion.error
  const hint =
    kind === 'shot'
      ? SHOT_HINT
      : repeat && values.next_due === null
        ? suggested
          ? `Suggested: ${repeat}. Change it if you need to.`
          : suggestion.error && "Couldn't suggest a date. Enter the next due date."
        : undefined

  const [asking, setAsking] = useState(false)
  const asked = useRef(false)
  const hintId = useId()
  // A tag number that was saved stays in reach, even if this is no longer the rabies shot.
  const hasTag = kind === 'shot' && Boolean(item?.is_rabies || event?.tag_number)
  const details = DETAILS[kind]
  const onScreen = [
    'given_on',
    'next_due_as_printed',
    ...(picker ? ['care_item_id'] : []),
    ...(kind === 'shot' ? ['clinic'] : []),
    ...(hasTag ? ['tag_number'] : []),
    ...details,
  ]
  const [open, setOpen] = useState(() => details.some((name) => values[name as TextField] !== ''))
  const showDetails = open || details.some((name) => name in errors)

  // Adding a new item picks it without a change to the list that `onChange` would see.
  const itemId = item?.id
  useEffect(() => submit.clear('care_item_id'), [itemId])

  function save(submitted: FormEvent) {
    submitted.preventDefault()
    const valid = submit.validate({
      ...(item
        ? {}
        : { care_item_id: `Choose a ${kind === 'shot' ? 'vaccine' : 'medicine'}, or add a new one` }),
      ...missingDay('given_on', day),
      ...(waiting
        ? { next_due_as_printed: 'Still looking up a date. Try again, or enter one.' }
        : {}),
    })
    if (!valid) return
    // A dose that was saved without a date has been asked about already.
    const isNews = !event || event.next_due_as_printed !== null
    if (repeat && !due && isNews && !asked.current) setAsking(true)
    else post()
  }

  function post() {
    // What this kind of form doesn't show stays as it was saved, because a PUT replaces it all.
    const text = (name: TextField, shown: boolean) => (shown ? values[name] : (event?.[name] ?? null))
    const body = {
      given_on: day,
      next_due_as_printed: due || null,
      product: values.product,
      lot_number: text('lot_number', kind === 'shot'),
      tag_number: text('tag_number', hasTag),
      duration_label: text('duration_label', kind === 'shot'),
      clinic: text('clinic', kind === 'shot'),
      notes: values.notes,
    }
    form.save(async () => {
      if (event) return send<CareEvent>('PUT', `/care-events/${event.id}`, body)
      const added = await send<CareEvent>('POST', '/care-events', { ...body, care_item_id: item!.id })
      if (added.clinic) lastClinic.set(added.clinic)
      return added
    }, onSaved)
  }

  const input = (name: TextField) => (
    <input
      autoComplete="off"
      value={values[name]}
      onChange={(e) => change({ [name]: e.target.value })}
    />
  )

  return (
    <form
      ref={submit.ref}
      className="form record"
      noValidate
      onSubmit={save}
      onChange={submit.onChange}
    >
      <FormProblem submit={submit} fields={onScreen} />
      {picker?.(errors.care_item_id)}
      <div className="pair">
        <Field label="Date given" name="given_on" error={errors.given_on}>
          <input type="date" value={day} onChange={(e) => form.setDay(e.target.value)} />
        </Field>
        <Field
          label="Next due"
          name="next_due_as_printed"
          error={errors.next_due_as_printed}
          describedBy={hint ? hintId : undefined}
        >
          <input type="date" value={due} onChange={(e) => change({ next_due: e.target.value })} />
        </Field>
      </div>
      {hint && (
        <p id={hintId} className="hint under-pair">
          {hint}
        </p>
      )}
      <AlreadyLogged
        day={day}
        count={form.sameDay.length}
        emails={form.sameDay.map((each) => each.created_by)}
      />
      {hasTag && (
        <Field label="Tag number" name="tag_number" error={errors.tag_number}>
          {input('tag_number')}
        </Field>
      )}
      {kind === 'shot' && (
        <Field label="Clinic" name="clinic" error={errors.clinic}>
          {input('clinic')}
        </Field>
      )}
      <details open={showDetails} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>More details</summary>
        <div className="form">
          <Field label="Product" name="product" error={errors.product}>
            {input('product')}
          </Field>
          {kind === 'shot' && (
            <>
              <Field label="Lot number" name="lot_number" error={errors.lot_number}>
                {input('lot_number')}
              </Field>
              <Field label="How long it lasts" name="duration_label" error={errors.duration_label}>
                {input('duration_label')}
              </Field>
            </>
          )}
          <Field label="Notes" name="notes" error={errors.notes}>
            <textarea rows={3} value={values.notes} onChange={(e) => change({ notes: e.target.value })} />
          </Field>
        </div>
      </details>
      <button type="submit" className="button large" disabled={submit.saving}>
        {event ? 'Save' : kind === 'shot' ? 'Save shot' : 'Save dose'}
      </button>
      {asking && (
        <ConfirmDialog
          title="Save without a next due date?"
          text={`${item!.name} will show as needing a date until one is added.`}
          confirmLabel="Save"
          onConfirm={() => {
            asked.current = true
            setAsking(false)
            post()
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </form>
  )
}

type TextField = 'product' | 'lot_number' | 'tag_number' | 'duration_label' | 'clinic' | 'notes'
