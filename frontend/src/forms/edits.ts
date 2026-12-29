import { useRef, useState } from 'react'

import { ApiError, apiFetch, send, SessionExpiredError } from '../api'
import { reloadShown } from '../useLoad'
import { useDraft } from './useDraft'

/**
 * The edits with `part` added. `pairs` are fields that only mean something together, such as
 * 3 and months: changing one keeps the other as it was shown then, so that it is never combined
 * with a half that someone else saves. Typing something and taking it back changes nothing.
 */
export function withEdit<Values extends object>(
  edits: Partial<Values>,
  part: Partial<Values>,
  saved: Values,
  pairs: (keyof Values)[][],
): Partial<Values> {
  const next = { ...edits, ...part }
  const shown = { ...saved, ...next }
  for (const name of Object.keys(part) as (keyof Values)[]) {
    const together = pairs.find((pair) => pair.includes(name)) ?? [name]
    const isBack = together.every((each) => shown[each] === saved[each])
    for (const each of together) {
      if (isBack) delete next[each]
      else next[each] = shown[each]
    }
  }
  return next
}

/**
 * What is typed into a form, kept as only the fields that were changed from `saved`. A field that
 * wasn't goes on showing what is saved, when that loads again. `pairs` are as in `withEdit`.
 */
export function useEdits<Values extends object>(
  key: string,
  saved: Values,
  pairs: (keyof Values)[][] = [],
) {
  const [edits, setEdits, draft] = useDraft<Partial<Values>>(key, {})
  // Two changes can come before the next render, and the second has to build on the first.
  const latest = useRef(edits)
  latest.current = edits
  /** These values, with what the person changed in place of theirs. */
  const over = (values: Values): Values => ({ ...values, ...edits })
  return {
    values: over(saved),
    over,
    change(part: Partial<Values>) {
      latest.current = withEdit(latest.current, part, saved, pairs)
      setEdits(latest.current)
    },
    draft,
  }
}

/** For the values of a new record, which start from what was known when the form opened. */
export function useFirst<T>(value: T): T {
  return useState(value)[0]
}

/**
 * Changes a saved record. A PUT replaces all of it, so it is read again right before, and
 * `toBody` puts the changes over that. Otherwise old values would undo what the other person has
 * changed since. If it can't be read, nothing is sent.
 */
export async function saveOver<T>(path: string, toBody: (now: T) => unknown): Promise<T> {
  const now = await apiFetch<T>(path).catch((error: unknown) => {
    const isGone = error instanceof ApiError && error.status === 404
    if (isGone || error instanceof SessionExpiredError) throw error
    // Only about this try, because an earlier one may have been saved without an answer.
    throw new Error("Couldn't check for newer changes, so this try saved nothing. Try again.")
  })
  return send<T>('PUT', path, toBody(now)).catch((error: unknown) => {
    // What it refuses may be the other person's value, which the form should then show.
    if (error instanceof ApiError && error.status === 422) void reloadShown()
    throw error
  })
}
