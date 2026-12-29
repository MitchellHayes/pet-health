import { type FormEvent, useEffect, useRef, useState } from 'react'

import { ApiError, mayHaveHappened } from '../api'
import { StatusMark } from '../components/StatusMark'
import { useOnline } from '../online'
import { useSession } from '../session'
import { reloadShown } from '../useLoad'

/**
 * What saving a form takes: one save at a time, the errors it came back with, and focus on the
 * first of them. Put `ref` around the fields. Nothing typed is touched when a save fails.
 * `onSaving` hears when a save starts and ends, for what is outside the form and has to wait.
 */
export function useSubmit(onSaving?: (saving: boolean) => void) {
  const { check } = useSession()
  const online = useOnline()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Counted, so that the same failure again brings focus back to it.
  const [failures, setFailures] = useState(0)
  const element = useRef<HTMLElement | null>(null)
  const busy = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!saving || !onSaving) return
    onSaving(true)
    return () => onSaving(false)
    // `onSaving` may be a new function each time, which changes nothing.
  }, [saving])

  useEffect(() => {
    if (failures === 0) return
    const within = element.current
    // Only its own: a form inside this one may still show an older error.
    const first =
      [...(within?.querySelectorAll<HTMLInputElement>('[aria-invalid="true"]') ?? [])].find(
        (control) => control.name in errors,
      ) ?? within?.querySelector<HTMLElement>('[data-problem]')
    first?.focus()
    // `errors` is set together with `failures`, and dropping one must not move focus.
  }, [failures])

  function fail(fields: Record<string, string>, message: string | null) {
    setErrors(fields)
    setProblem(message)
    setFailures((count) => count + 1)
  }

  /** Whether there is nothing to fix first. `problems` are what the form found, by field. */
  function validate(problems: Record<string, string> = {}): boolean {
    // A date typed partway reads as empty, which would be saved as no date at all.
    const unfinished = [...(element.current?.querySelectorAll('input') ?? [])].filter(
      (input) => input.validity.badInput,
    )
    const found = {
      ...problems,
      ...Object.fromEntries(unfinished.map((input) => [input.name, 'Finish the date, or clear it'])),
    }
    if (Object.keys(found).length === 0) return true
    fail(found, null)
    return false
  }

  /**
   * Does `work`, then `done` with its answer. `unclear` gives what to say when it may have been
   * saved anyway. If the form has gone in the meantime, `gone` is called instead of `done`, with
   * the error if there was one, and whatever is on the screen now loads again.
   */
  async function run<T>(
    work: () => Promise<T>,
    done: (result: T) => void,
    { unclear, gone }: { unclear?(): Promise<string>; gone?(error?: unknown): void } = {},
  ): Promise<void> {
    if (busy.current) return
    setErrors({})
    setProblem(null)
    if (!validate()) return

    const leave = (error?: unknown) => {
      gone?.(error)
      void reloadShown()
    }
    busy.current = true
    setSaving(true)
    try {
      const result = await work()
      if (mounted.current) done(result)
      else leave()
    } catch (error) {
      const expired = check(error)
      const unsure = mounted.current && mayHaveHappened(error) && (await unclear?.())
      if (!mounted.current) return leave(error)
      if (expired) return
      if (unsure) return fail({}, unsure)
      const fields = error instanceof ApiError ? error.fields : {}
      // With field errors, the message is only the status number.
      fail(fields, Object.keys(fields).length > 0 ? null : (error as Error).message)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  /** Drops the errors of these fields. */
  function clear(...names: string[]) {
    setErrors((before) => {
      if (!names.some((name) => name in before)) return before
      return Object.fromEntries(Object.entries(before).filter(([name]) => !names.includes(name)))
    })
  }

  return {
    ref: (node: HTMLElement | null) => {
      element.current = node
    },
    errors,
    problem,
    saving,
    /** Whether its save button has to wait: for this save, or for a connection. */
    blocked: saving || !online,
    validate,
    run,
    clear,
    /** For the element around the fields: a field's error goes once it is changed. */
    onChange(event: FormEvent) {
      clear((event.target as HTMLInputElement).name)
    },
  }
}

export type Submit = ReturnType<typeof useSubmit>

/** What went wrong that no field on the screen can show. `fields` names the ones that can. */
export function FormProblem({ submit, fields = [] }: { submit: Submit; fields?: string[] }) {
  const messages = Object.entries(submit.errors)
    .filter(([name]) => !fields.includes(name))
    .map(([, message]) => message)
  if (submit.problem !== null) messages.unshift(submit.problem)
  if (messages.length === 0) return null

  return (
    <div className="problem" role="alert" tabIndex={-1} data-problem>
      <StatusMark status="overdue" size={18} />
      <div>
        {messages.map((message, index) => (
          <p key={index}>{message}</p>
        ))}
      </div>
    </div>
  )
}

/** An empty box is null. Anything that isn't a number is for the server to refuse. */
export function numberOrText(text: string): number | string | null {
  if (text.trim() === '') return null
  return Number.isFinite(Number(text)) ? Number(text) : text
}

/** How adding something went, for when its form has gone. */
export function sayAdded(name: string, error: unknown, unresolved: boolean): string {
  const what = name.trim() || 'It'
  if (error === undefined) return `Added ${what}`
  if (unresolved || mayHaveHappened(error)) return `Couldn't confirm ${what} was added`
  return `${what} wasn't added`
}

/** Waits while a save is on its way: closing the form then would hide what it saved. */
export function CancelButton({ submit, onCancel }: { submit: Submit; onCancel(): void }) {
  return (
    <button type="button" className="button secondary" disabled={submit.saving} onClick={onCancel}>
      Cancel
    </button>
  )
}
