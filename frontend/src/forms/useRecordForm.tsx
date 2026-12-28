import { type ReactNode, useRef } from 'react'

import { useMessage } from '../components/Message'
import { shortDay } from '../dates'
import { mayHaveHappened } from '../markGiven'
import { useLoad } from '../useLoad'
import { who } from '../words'
import { useDraft } from './useDraft'
import { useSubmit } from './useSubmit'

/**
 * What the forms for a shot, med, visit and weight share: what is typed, the day it was, and
 * saving it without adding it twice by accident.
 */
export function useRecordForm<T, Values extends object>({
  draftKey,
  initial,
  savedDay,
  today,
  what,
  list,
  dayOf,
}: {
  draftKey: string
  initial: Values
  /** The day of the record being changed. Without one, a new record is being added. */
  savedDay?: string
  today: string
  /** What to call the record in a message. */
  what: { name: string; dogName?: string }
  /** Where the records like this one are listed. Null if it isn't known yet. */
  list: string | null
  dayOf(record: T): string
}) {
  const isNew = savedDay === undefined
  const [values, setValues, draft] = useDraft(draftKey, initial)
  // New records share it, so that switching tab keeps the date. Null until something is typed.
  const [chosenDay, setDay, dayDraft] = useDraft<string | null>(
    isNew ? 'new:day' : `${draftKey}:day`,
    savedDay ?? null,
  )
  const day = chosenDay ?? today
  const submit = useSubmit()
  const message = useMessage()
  const { data, reload } = useLoad<T[]>(isNew ? list : null)
  const isSameDay = (record: T) => dayOf(record) === day
  // Whether an earlier try may have been saved without that showing on the screen yet.
  const unsure = useRef(false)
  const saved = useRef(false)

  /** Makes sure that what is already logged for the day has been shown before adding to it. */
  async function checkDay() {
    if (data && !unsure.current) return
    const records = await reload()
    if (!records) {
      throw new Error(
        unsure.current
          ? CANNOT_CHECK
          : "Couldn't check what is already logged, so nothing was saved. Try again.",
      )
    }
    unsure.current = false
    if (records.some(isSameDay)) {
      throw new Error('Something is already logged for that day. Save again to add another record.')
    }
  }

  /** What to say when a save got no clear answer. */
  async function unclear() {
    // Changing a record twice does no harm.
    if (!isNew) return "Couldn't confirm it saved. Save again to make sure."
    const records = await reload()
    unsure.current = records === undefined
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
    else if (mayHaveHappened(error)) message.show(`Couldn't confirm ${whole} was saved`)
    else message.show(`${whole} wasn't saved`)
  }

  return {
    isNew,
    submit,
    values,
    change(part: Partial<Values>) {
      setValues({ ...values, ...part })
      // From here on the date shown is part of what was typed, even past midnight.
      setDay(day)
    },
    day,
    setDay,
    /** The records already logged for the day. */
    sameDay: data?.filter(isSameDay) ?? [],
    /** Does `work`, then `onSaved`, once. The form is finished then, and has to be replaced. */
    save(work: () => Promise<T>, onSaved: (record: T) => void) {
      if (saved.current) return
      // It stays the date that was meant, however long signing in again takes.
      setDay(day)
      void submit.run(
        async () => {
          if (isNew) await checkDay()
          const record = await work()
          saved.current = true
          draft.clear()
          dayDraft.clear()
          return record
        },
        onSaved,
        { unclear, gone },
      )
    },
  }
}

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
