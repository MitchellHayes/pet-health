import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Link } from 'react-router'

import { Attach, fileOf, type FileValues } from '../components/Attach'
import { Chevron } from '../components/Chevron'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Field } from '../components/Field'
import { Rows } from '../components/Rows'
import type { LogStart } from '../screens/LogPage'
import { lastClinic } from '../storage'
import type { CareEvent, CareItem, Kind } from '../types'
import { useLoad } from '../useLoad'
import { repeatText } from '../words'
import { useDueDateFocus } from './dueDate'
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
  dogId,
  dogName,
  onSaving,
}: {
  item: CareItem | null
  event?: CareEvent
  today: string
  /** `uploaded` says whether its file was uploaded by this form. */
  onSaved(event: CareEvent, uploaded: boolean): void
  kind?: Kind
  picker?(error: string | undefined): ReactNode
  /** The dog picked on the Add screen, which can change while the form is open. */
  dogId?: number
  dogName?: string
  onSaving?(saving: boolean): void
}) {
  const kind = item?.kind ?? pickedKind
  const fileDog = dogId ?? item?.dog_id
  const form = useRecordForm<CareEvent, Values>({
    draftKey: event ? `event:${event.id}` : `new:${kind}`,
    record: event,
    valuesOf: (from) => ({
      // Null until it is edited, so that a suggestion can still fill it.
      next_due: from ? (from.next_due_as_printed ?? '') : null,
      product: from?.product ?? '',
      lot_number: from?.lot_number ?? '',
      tag_number: from?.tag_number ?? '',
      duration_label: from?.duration_label ?? '',
      clinic: from ? (from.clinic ?? '') : (lastClinic.get() ?? ''),
      notes: from?.notes ?? '',
      for_dog: null,
      due_for: null,
      ...fileOf(from),
    }),
    path: '/care-events',
    today,
    what: { name: item?.name ?? '', dogName },
    list: item && `/care-events?care_item_id=${item.id}`,
    dayOf: (each) => each.given_on,
    onSaving,
  })
  const { submit, values, day } = form
  const change = (part: Partial<Values>) => form.change({ for_dog: dogId ?? null, ...part })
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
  const waiting = Boolean(
    repeat && values.next_due === null && day && !suggestion.data && !suggestion.error,
  )
  const hint =
    kind === 'shot'
      ? SHOT_HINT
      : repeat && values.next_due === null
        ? suggested
          ? `Suggested: ${repeat}. Change it if you need to.`
          : suggestion.error && "Couldn't suggest a date. Enter the next due date."
        : undefined

  const dueField = useDueDateFocus()
  const [asking, setAsking] = useState(false)
  const [uploading, setUploading] = useState(false)
  // The item that going without a date was agreed to for.
  const askedFor = useRef<number | null>(null)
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
  // It may have said to wait for the suggestion.
  useEffect(() => {
    if (!waiting) submit.clear('next_due_as_printed')
  }, [waiting])

  // What was typed for one dog or medicine must not be saved for another. Before the screen is
  // drawn, so that nobody sees or saves it. It is noted with the values, as they outlast the form.
  useLayoutEffect(() => {
    if (event) return
    if (dogId !== undefined && values.for_dog !== null && values.for_dog !== dogId) {
      change({ next_due: null, due_for: null, tag_number: '', lot_number: '' })
    } else if (itemId !== undefined && values.next_due !== null && values.due_for !== itemId) {
      // A shot's date is from the paperwork, so it stays when the vaccine is corrected.
      const isOther = kind === 'med' && values.due_for !== null
      change(isOther ? { next_due: null, due_for: null } : { due_for: itemId })
    }
  }, [dogId, itemId, values])

  // What was typed here goes along to the form for several.
  const log: LogStart = {
    line: { item: String(itemId ?? ''), given: day, due, tag: values.tag_number },
    clinic: values.clinic,
    uploaded: values.uploaded,
  }

  function save(submitted: FormEvent) {
    submitted.preventDefault()
    if (uploading) return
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
    if (repeat && !due && isNews && askedFor.current !== item!.id) setAsking(true)
    else post()
  }

  function post() {
    form.save((values, day, now) => {
      // What this kind of form doesn't show stays as it is saved, because a PUT replaces it all.
      const text = (name: TextField, shown: boolean) => (shown ? values[name] : (now?.[name] ?? null))
      return {
        given_on: day,
        next_due_as_printed: (values.next_due ?? suggested) || null,
        product: values.product,
        lot_number: text('lot_number', kind === 'shot'),
        tag_number: text('tag_number', hasTag),
        duration_label: text('duration_label', kind === 'shot'),
        clinic: text('clinic', kind === 'shot'),
        notes: values.notes,
        document_id: values.document?.id ?? null,
        ...(now
          ? {}
          : {
              care_item_id: item!.id,
              // The server refuses if the day has others, which the person hasn't been told of.
              seen_ids: form.sameDay.map(({ id }) => id),
            }),
      }
    }, (saved) => onSaved(saved, values.uploaded))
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
      <Rows>
        {picker?.(errors.care_item_id)}
        <Field label="Given" name="given_on" error={errors.given_on} today={today}>
          <input type="date" value={day} onChange={(e) => form.setDay(e.target.value)} />
        </Field>
        <Field
          label="Next due"
          name="next_due_as_printed"
          error={errors.next_due_as_printed}
          describedBy={hint ? hintId : undefined}
          today={today}
        >
          <input
            ref={dueField}
            type="date"
            value={due}
            onChange={(e) => change({ next_due: e.target.value, due_for: itemId ?? null })}
          />
        </Field>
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
      </Rows>
      {hint && (
        <p id={hintId} className="hint under-rows">
          {hint}
        </p>
      )}
      <AlreadyLogged
        day={day}
        count={form.sameDay.length}
        emails={form.sameDay.map((each) => each.created_by)}
      />
      {fileDog !== undefined && (
        <Attach dogId={fileDog} value={values} onChange={change} onBusy={setUploading}>
          {picker && kind === 'shot' && (
            <Link to={`/documents/${values.document?.id}/log`} state={{ log }} className="log-more">
              Log more vaccines from this page
              <Chevron />
            </Link>
          )}
        </Attach>
      )}
      <details open={showDetails} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          More details
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 6 L8 11 L13 6" />
          </svg>
        </summary>
        <Rows>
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
        </Rows>
      </details>
      <button type="submit" className="button" disabled={submit.blocked || uploading}>
        {event ? 'Save' : kind === 'shot' ? 'Save vaccine' : 'Save dose'}
      </button>
      {asking && (
        <ConfirmDialog
          title="Save without a next due date?"
          text={`${item!.name} will show as needing a date until one is added.`}
          confirmLabel="Save"
          onConfirm={() => {
            askedFor.current = item!.id
            setAsking(false)
            post()
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </form>
  )
}

type Values = Record<TextField, string> & FileValues & {
  /** Null until it is edited. */
  next_due: string | null
  /** The dog that the form was filled in for. */
  for_dog: number | null
  /** The item that `next_due` was entered for. */
  due_for: number | null
}

type TextField = 'product' | 'lot_number' | 'tag_number' | 'duration_label' | 'clinic' | 'notes'
