import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'

import { ApiError, isConflict, mayHaveHappened, send } from '../api'
import { Field } from '../components/Field'
import { EditHeader } from '../components/FormHeader'
import { Rows } from '../components/Rows'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { useMessage } from '../components/Message'
import { Pages, PagesDialog } from '../components/Pages'
import { StatusMark } from '../components/StatusMark'
import { ItemForm } from '../forms/ItemForm'
import { useSetPending } from '../forms/pending'
import { useDraft } from '../forms/useDraft'
import { FormProblem, useSubmit } from '../forms/useSubmit'
import { useSession } from '../session'
import { lastClinic } from '../storage'
import type { CareEvent, CareItem, DocumentInfo, Today } from '../types'
import { reloadShown, useLoad } from '../useLoad'
import { count, who } from '../words'
import { SeeDogs } from './Missing'

/** What a list of vaccines holds when a new one is being added. */
const NEW = 'new'
/** The most the server saves at once. */
const MOST = 50

/** One vaccine on one day, as typed. */
type Line = { key: number; item: string; given: string; due: string; tag: string }

/** What the form starts with when it is opened from a half-filled one, as the link's `state`. */
export type LogStart = {
  line: Omit<Line, 'key'>
  clinic: string
  /** Whether the file was uploaded just before, so that Undo may delete it too. */
  uploaded: boolean
}

/** Logs every vaccine that one page lists. They are saved together, or not at all. */
export function LogPage() {
  const { id } = useParams()
  const file = useLoad<DocumentInfo>(`/documents/${id}`)
  const ofDog = (path: string) => (file.data ? `${path}?dog_id=${file.data.dog_id}` : null)
  const today = useLoad<Today>('/today')
  const items = useLoad<CareItem[]>(ofDog('/care-items'))
  const events = useLoad<CareEvent[]>(ofDog('/care-events'))
  const failed = [file, today, items, events].find((each) => each.error)
  const dog = today.data?.dogs.find((each) => each.id === file.data?.dog_id)

  if (file.error instanceof ApiError && [404, 422].includes(file.error.status)) {
    return (
      <>
        <Heading title="That file no longer exists" />
        <SeeDogs />
      </>
    )
  }
  return (
    <>
      <EditHeader
        title={dog ? `Log vaccines for ${dog.name}` : 'Log vaccines'}
        backTo={`/documents/${id}`}
        backLabel="Back to the file"
      />
      {failed && <LoadError error={failed.error!} reload={failed.reload} />}
      {file.data && today.data && items.data && events.data && dog && (
        <LogForm
          key={file.data.id}
          file={file.data}
          dog={dog}
          today={today.data.today}
          items={items.data}
          reloadItems={items.reload}
          events={events.data}
          reloadEvents={events.reload}
        />
      )}
    </>
  )
}

function LogForm({
  file,
  dog,
  today,
  items,
  reloadItems,
  events,
  reloadEvents,
}: {
  file: DocumentInfo
  dog: { id: number; name: string }
  today: string
  items: CareItem[]
  reloadItems(): Promise<unknown>
  events: CareEvent[]
  reloadEvents(): Promise<CareEvent[] | undefined>
}) {
  const start = useLocation().state?.log as LogStart | undefined
  const [typed, setTyped, draft] = useDraft<{ lines: Line[]; clinic: string }>(`log:${file.id}`, {
    lines: [{ key: 0, ...(start?.line ?? { item: '', given: today, due: '', tag: '' }) }],
    clinic: start?.clinic ?? lastClinic.get() ?? '',
  })
  const { lines, clinic } = typed
  const submit = useSubmit()
  const { errors } = submit
  const { check } = useSession()
  const message = useMessage()
  const navigate = useNavigate()
  const [enlarged, setEnlarged] = useState(false)
  // Kept apart from the list, so that a new vaccine stays chosen even if that can't be reloaded.
  const [added, setAdded] = useState<CareItem[]>([])
  const [savingItem, setSavingItem] = useState(false)
  const saving = submit.saving || savingItem
  useSetPending(saving)
  const more = useRef<HTMLButtonElement>(null)

  const vaccines = [...items, ...added.filter(({ id }) => !items.some((item) => item.id === id))].filter(
    (item) => item.active && item.kind === 'shot',
  )
  const itemOf = (line: Line) => vaccines.find((item) => String(item.id) === line.item)
  // One at a time, because there is one form for it.
  const adding = lines.find((line) => line.item === NEW)
  /** What is logged already for the line's vaccine and day. */
  const loggedFor = (line: Line, all = events) =>
    all.filter((each) => String(each.care_item_id) === line.item && each.given_on === line.given)

  function setLine(key: number, part: Partial<Line>) {
    // An error names a line by its place, and only the changed field's own is dropped by itself.
    setTyped({ ...typed, lines: lines.map((line) => (line.key === key ? { ...line, ...part } : line)) })
  }

  function addLine() {
    const last = lines.at(-1)!
    const key = Math.max(...lines.map((line) => line.key)) + 1
    setTyped({ ...typed, lines: [...lines, { key, item: '', given: last.given, due: '', tag: '' }] })
    // It is in the page after the next render.
    setTimeout(() => document.getElementById(`line-${key}`)?.querySelector('select')?.focus())
  }

  function removeLine(key: number) {
    setTyped({ ...typed, lines: lines.filter((line) => line.key !== key) })
    // Errors name lines by their place, and those have moved.
    submit.clear(...Object.keys(errors))
    more.current?.focus()
  }

  /** How many vaccines will have no due date once this is saved, going by their latest day. */
  const undated = new Set(lines.map(itemOf).filter((item) => item !== undefined))
  for (const item of undated) {
    const doses = [
      ...lines.filter((line) => itemOf(line) === item),
      ...events
        .filter((each) => each.care_item_id === item.id)
        .map((each) => ({ given: each.given_on, due: each.next_due_as_printed ?? '' })),
    ]
    const latest = doses.map((each) => each.given).sort().at(-1)
    if (doses.some((each) => each.given === latest && each.due)) undated.delete(item)
  }

  /** The records that an earlier try has saved after all, or undefined if it saved none. */
  function findSaved(now: CareEvent[]): CareEvent[] | undefined {
    const before = new Set(draft.tries())
    const found = lines.map((line) =>
      loggedFor(line, now).find((each) => !before.has(String(each.id)) && each.document_id === file.id),
    )
    return found.every((each) => each !== undefined) ? found : undefined
  }

  async function work(): Promise<CareEvent[]> {
    const wasTried = draft.tries().length > 0
    if (wasTried) {
      const saved = findSaved(events)
      if (saved) return saved
    } else {
      // Noted first, because signing in again can cut the save off before it is answered. What was
      // logged before the first try is kept, to tell it from what the try saved, even after a reload.
      draft.setTries(['tried', ...events.map((each) => String(each.id))])
    }
    try {
      return await send<CareEvent[]>('POST', '/care-events/batch', {
        events: lines.map((line) => ({
          care_item_id: Number(line.item),
          given_on: line.given,
          next_due_as_printed: line.due || null,
          tag_number: itemOf(line)?.is_rabies ? line.tag : null,
          clinic,
          document_id: file.id,
          // The server refuses if the day has others, which the person hasn't been told of.
          seen_ids: loggedFor(line).map((each) => each.id),
        })),
      })
    } catch (error) {
      const unsure = mayHaveHappened(error)
      if (!unsure && !wasTried) draft.setTries([])
      if (!unsure && !isConflict(error)) throw error
      const now = await reloadEvents()
      const saved = now && (unsure || wasTried) ? findSaved(now) : undefined
      if (saved) return saved
      if (!unsure) {
        throw new Error('Something was just logged for one of these days. Check the list, then save again.')
      }
      throw new Error(
        now
          ? "Couldn't confirm they were saved, and none are logged so far. Try again."
          : "Couldn't confirm they were saved. Try again when you are back online.",
      )
    }
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const problems = lines.flatMap((line, index) => [
      ...(itemOf(line) ? [] : [[`events.${index}.care_item_id`, 'Choose a vaccine, or add a new one']]),
      ...(line.given ? [] : [[`events.${index}.given_on`, 'Enter a date']]),
    ])
    if (!submit.validate(Object.fromEntries(problems))) return
    const what = `${count(lines.length, 'record')} for ${dog.name}`
    void submit.run(
      async () => {
        const saved = await work()
        if (clinic.trim()) lastClinic.set(clinic.trim())
        draft.clear()
        return saved
      },
      (saved) => {
        message.show(`Saved ${what}`, {
          label: 'Undo',
          run: () => void undo(saved.map((each) => each.id)),
        })
        navigate(`/dogs/${dog.id}`)
      },
      {
        gone(error) {
          if (error === undefined) message.show(`Saved ${what}`)
          else if (draft.tries().length > 0) message.show(`Couldn't confirm ${what} were saved`)
          else message.show(`${what} weren't saved`)
        },
      },
    )
  }

  /** Deletes what was just saved. What can't be deleted is counted, and can be tried again. */
  async function undo(ids: number[]) {
    const left: number[] = []
    let problem: unknown
    for (const id of ids) {
      try {
        // The file goes with the last of them, if it was uploaded for this.
        await send('DELETE', `/care-events/${id}${start?.uploaded ? '?paperwork=delete' : ''}`)
      } catch (error) {
        // Already gone is what was wanted.
        if (error instanceof ApiError && error.status === 404) continue
        left.push(id)
        problem ??= error
      }
    }
    await reloadShown()
    if (left.length === 0) {
      message.show(`Undone: ${count(ids.length, 'record')} for ${dog.name}.`)
      return
    }
    message.show(
      `Couldn't undo it all. ${count(left.length, 'record')} for ${dog.name} may still be saved.`,
      { label: 'Undo', run: () => void undo(left) },
    )
    // Last, so that the notice takes focus.
    check(problem)
  }

  const shown = lines.flatMap((line, index) =>
    ['care_item_id', 'given_on', 'next_due_as_printed', ...(itemOf(line)?.is_rabies ? ['tag_number'] : [])].map(
      (name) => `events.${index}.${name}`,
    ),
  )

  return (
    <>
      {/* In view while typing, where the screen has the room. */}
      <div className="page-strip">
        <div className="page-frame">
          <div className="page-scroll" tabIndex={0} role="group" aria-label="The page">
            <Pages document={file} />
          </div>
          <span className="enlarge">
            <button type="button" aria-label="Make the page larger" onClick={() => setEnlarged(true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M14 4 H20 V10 M20 4 L13.5 10.5 M10 20 H4 V14 M4 20 L10.5 13.5" />
              </svg>
            </button>
          </span>
        </div>
      </div>
      <form ref={submit.ref} className="form record" noValidate onSubmit={save} onChange={submit.onChange}>
        <FormProblem submit={submit} fields={shown} />
        <p className="hint">
          Add a row for each vaccine and each day it was given. Copy due dates from the page. If none is
          printed, leave it blank and ask the vet.
        </p>
        {lines.map((line, index) => {
          const name = (field: string) => `events.${index}.${field}`
          const item = itemOf(line)
          const logged = loggedFor(line)
          return (
            <fieldset key={line.key} id={`line-${line.key}`} className="line" disabled={submit.saving}>
              <legend className="visually-hidden">Record {index + 1}</legend>
              <div className="line-head">
                <VaccineList
                  name={name('care_item_id')}
                  error={errors[name('care_item_id')]}
                  disabled={savingItem}
                  value={item || line.item === NEW ? line.item : ''}
                  onChange={(value) => setLine(line.key, { item: value })}
                >
                  <option value="">Choose one</option>
                  {vaccines.map((each) => (
                    <option key={each.id} value={each.id}>
                      {each.name}
                    </option>
                  ))}
                  {(!adding || adding === line) && <option value={NEW}>Add new…</option>}
                </VaccineList>
                {lines.length > 1 && (
                  <button
                    type="button"
                    className="remove"
                    aria-label={`Remove record ${index + 1}`}
                    disabled={saving}
                    onClick={() => removeLine(line.key)}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M6 6 L18 18 M18 6 L6 18" />
                    </svg>
                  </button>
                )}
              </div>
              {line === adding && (
                <div role="group" aria-label="New vaccine" className="new-item">
                  <ItemForm
                    dogId={dog.id}
                    kind="shot"
                    short
                    onSaving={setSavingItem}
                    onSaved={(created) => {
                      message.show(`Added ${created.name}`)
                      setAdded((before) => [...before, created])
                      setLine(line.key, { item: String(created.id) })
                      submit.clear(name('care_item_id'))
                      setTimeout(() =>
                        document.getElementById(`line-${line.key}`)?.querySelector('select')?.focus(),
                      )
                      void reloadItems()
                    }}
                  />
                </div>
              )}
              <div className="pair">
                <Field label="Given" name={name('given_on')} error={errors[name('given_on')]} today={today}>
                  <input
                    type="date"
                    value={line.given}
                    onChange={(event) => setLine(line.key, { given: event.target.value })}
                  />
                </Field>
                <Field
                  label="Next due"
                  name={name('next_due_as_printed')}
                  error={errors[name('next_due_as_printed')]}
                  today={today}
                >
                  <input
                    type="date"
                    value={line.due}
                    onChange={(event) => setLine(line.key, { due: event.target.value })}
                  />
                </Field>
              </div>
              {item?.is_rabies && (
                <Field label="Tag number" name={name('tag_number')} error={errors[name('tag_number')]}>
                  <input
                    autoComplete="off"
                    value={line.tag}
                    onChange={(event) => setLine(line.key, { tag: event.target.value })}
                  />
                </Field>
              )}
              <div className="already" aria-live="polite">
                {logged.length > 0 && (
                  <p>
                    Already logged for that day by{' '}
                    {[...new Set(logged.map((each) => who(each.created_by)))].join(' and ')}. Remove this
                    row unless it was given twice.
                  </p>
                )}
              </div>
            </fieldset>
          )
        })}
        {lines.length < MOST && (
          <button ref={more} type="button" className="button secondary" disabled={saving} onClick={addLine}>
            Add another
          </button>
        )}
        <Rows>
          <Field label="Clinic for all of them" name="clinic" error={errors.clinic}>
            <input
              autoComplete="off"
              value={clinic}
              onChange={(event) => setTyped({ ...typed, clinic: event.target.value })}
            />
          </Field>
        </Rows>
        {undated.size > 0 && (
          <p className="hint undated">
            <StatusMark status="date_needed" size={18} />
            <span>
              {undated.size === 1
                ? '1 vaccine has no due date and will say "Date needed".'
                : `${undated.size} vaccines have no due date and will say "Date needed".`}
            </span>
          </p>
        )}
        <button type="submit" className="button" disabled={saving || submit.blocked}>
          Save {count(lines.length, 'record')}
        </button>
      </form>
      {enlarged && <PagesDialog document={file} onClose={() => setEnlarged(false)} />}
    </>
  )
}

/** A row's heading, which is the list to pick its vaccine from. Its label is only spoken. */
function VaccineList({
  name,
  error,
  disabled,
  value,
  onChange,
  children,
}: {
  name: string
  error?: string
  disabled: boolean
  value: string
  onChange(value: string): void
  children: ReactNode
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id} className="visually-hidden">
        Vaccine
      </label>
      <div className="value">
        <select
          id={id}
          name={name}
          className="pick"
          aria-describedby={error && `${id}-error`}
          aria-invalid={error ? true : undefined}
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {children}
        </select>
        <svg className="chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 6 L8 11 L13 6" />
        </svg>
      </div>
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          <StatusMark status="overdue" size={16} />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}
