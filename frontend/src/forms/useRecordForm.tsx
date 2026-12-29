import { type ReactNode, useRef } from 'react'

import { apiFetch, isConflict, mayHaveHappened, send, SessionExpiredError } from '../api'
import { useMessage } from '../components/Message'
import { shortDay } from '../dates'
import { lastClinic } from '../storage'
import { useLoad } from '../useLoad'
import { who } from '../words'
import { saveOver, useEdits, useFirst } from './edits'
import { useDraft } from './useDraft'
import { useSubmit } from './useSubmit'

/**
 * What the forms for a shot, med, visit and weight share: what is typed, the day it was, and
 * saving it without adding it twice by accident.
 */
export function useRecordForm<T extends { id: number }, Values extends object>({
  draftKey,
  record,
  valuesOf,
  path,
  today,
  what,
  list,
  dayOf,
  onSaving,
}: {
  draftKey: string
  /** The record being changed. Without one, a new record is being added. */
  record?: T
  /** What a record has in the form's fields, or what a new one starts with. */
  valuesOf(record?: T): Values
  /** Where records like this one are in the API. */
  path: string
  today: string
  /** What to call the record in a message. */
  what: { name: string; dogName?: string }
  /** Where those for the same item or dog are listed. Null if it isn't known yet. */
  list: string | null
  dayOf(record: T): string
  /** Hears when a save starts and ends. */
  onSaving?(saving: boolean): void
}) {
  const isNew = record === undefined
  const savedDay = record && dayOf(record)
  const first = useFirst(valuesOf(record))
  const { values, over, change, draft } = useEdits(draftKey, isNew ? first : valuesOf(record))
  // New records share it, so that switching tab keeps the date. Null until it is chosen.
  const [chosenDay, setDay, dayDraft] = useDraft<string | null>(
    isNew ? 'new:day' : `${draftKey}:day`,
    null,
  )
  const day = chosenDay ?? savedDay ?? today
  const submit = useSubmit(onSaving)
  const message = useMessage()
  const { data, reload } = useLoad<T[]>(isNew ? list : null)
  const isSameDay = (record: T) => dayOf(record) === day
  const sameDay = data?.filter(isSameDay) ?? []
  // Whether an earlier try got no clear answer, so that it may have been saved. Tries are noted
  // by their list, which is that of the item or dog they were for.
  const isUnresolved = () => draft.tries().includes(list!)
  const saved = useRef(false)

  /**
   * Makes sure that everything logged for the day has been shown before adding to it, by this
   * form's last try or by the other person. Not with `reload`, which gives up if the person leaves.
   */
  async function checkDay() {
    const records = await apiFetch<T[]>(list!).catch((error: unknown) => {
      if (error instanceof SessionExpiredError) throw error
      throw new Error(
        isUnresolved()
          ? CANNOT_CHECK
          : "Couldn't check what is already logged, so nothing was saved. Try again.",
      )
    })
    const shown = new Set(sameDay.map(({ id }) => id))
    if (records.filter(isSameDay).every(({ id }) => shown.has(id))) return
    await reload()
    throw new Error(ALREADY_THERE)
  }

  /** What to say when a save got no clear answer. */
  async function unclear() {
    // Changing a record twice does no harm.
    if (!isNew) return "Couldn't confirm it saved. Save again to make sure."
    const records = await reload()
    if (!records) return CANNOT_CHECK
    return records.some(isSameDay)
      ? "Couldn't confirm it saved. Check what is already logged for that day before saving again."
      : "Couldn't confirm it saved, and nothing is logged for that day so far. Try again."
  }

  /** The person has moved on, so how it went can only be said in a message. */
  function gone(error?: unknown) {
    const { name, dogName } = what
    const whole = dogName ? `${name} for ${dogName}` : name
    if (error === undefined) message.show(`${name} saved${dogName ? ` for ${dogName}` : ''}`)
    else if (isUnresolved() || mayHaveHappened(error)) {
      message.show(`Couldn't confirm ${whole} was saved`)
    } else message.show(`${whole} wasn't saved`)
  }

  return {
    isNew,
    submit,
    values,
    change(part: Partial<Values>) {
      change(part)
      // From here on the date shown is part of what was typed, even past midnight.
      if (isNew) setDay(day)
    },
    day,
    setDay: (next: string) => setDay(next === savedDay ? null : next),
    /** Every record for the same item or dog, once loaded. Undefined for a saved record. */
    records: data,
    /** The records already logged for the day. */
    sameDay,
    /**
     * Saves what `toBody` makes of the values and the day, then calls `onSaved`, once. The form is
     * finished then, and has to be replaced. For a saved record, everything the person didn't
     * change comes from `now`, which is how it is saved at that moment.
     */
    save(toBody: (values: Values, day: string, now?: T) => object, onSaved: (record: T) => void) {
      if (saved.current) return
      // It stays the date that was meant, however long signing in again takes.
      if (isNew) setDay(day)
      void submit.run(
        async () => {
          if (isNew) await checkDay()
          const before = draft.tries()
          // Noted first, because signing in again can cut the save off before it is answered.
          draft.setTries([...before, list!])
          const work = isNew
            ? send<T>('POST', path, toBody(values, day))
            : saveOver<T>(`${path}/${record.id}`, (now) =>
                toBody(over(valuesOf(now)), chosenDay ?? dayOf(now), now),
              )
          const result = await work.catch(async (error: unknown) => {
            if (!mayHaveHappened(error)) draft.setTries(before)
            if (isNew && isConflict(error)) {
              // Logged by someone else since `checkDay` looked.
              await reload()
              throw new Error(ALREADY_THERE)
            }
            throw error
          })
          saved.current = true
          if (isNew && 'clinic' in result && typeof result.clinic === 'string') {
            lastClinic.set(result.clinic)
          }
          draft.clear()
          dayDraft.clear()
          return result
        },
        onSaved,
        { unclear, gone },
      )
    },
  }
}

const ALREADY_THERE =
  'Something is already logged for that day. Save again to add another record.'

const CANNOT_CHECK =
  "Couldn't confirm it saved, or check what is already logged. Try again when you are back online."

/** Says that the day already has records. It has to stay in the page to be announced. */
export function AlreadyLogged({
  day,
  count,
  emails = [],
}: {
  day: string
  count: number
  emails?: string[]
}): ReactNode {
  const names = [...new Set(emails.map(who))].join(' and ')
  return (
    <div className="already" aria-live="polite">
      {count > 0 && (
        <p>
          Already logged for {shortDay(day)}
          {names && ` by ${names}`}. Saving adds {count === 1 ? 'a second' : 'another'} record.
        </p>
      )}
    </div>
  )
}

/** For `validate`: the server would only say how a date is written. */
export function missingDay(name: string, day: string): Record<string, string> {
  return day === '' ? { [name]: 'Enter a date' } : {}
}
