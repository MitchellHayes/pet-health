import { type FormEvent, useEffect, useRef, useState } from 'react'

import { ApiError } from '../api'
import { useSession } from '../session'

/**
 * What saving a form takes: one save at a time, the errors it came back with, and focus on the
 * first of them. Put `ref` around the fields. Nothing typed is touched when a save fails.
 */
export function useSubmit() {
  const { check } = useSession()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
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
    if (failures === 0) return
    const within = element.current
    const first =
      within?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      within?.querySelector<HTMLElement>('[data-problem]')
    first?.focus()
  }, [failures])

  function fail(fields: Record<string, string>, message: string | null) {
    setErrors(fields)
    setProblem(message)
    setFailures((count) => count + 1)
  }

  /** Does `work`, then `done` with its answer, unless the form has gone in the meantime. */
  async function run<T>(work: () => Promise<T>, done: (result: T) => void): Promise<void> {
    if (busy.current) return
    setErrors({})
    setProblem(null)

    // A date typed partway reads as empty, which would be saved as no date at all.
    const unfinished = [...(element.current?.querySelectorAll('input') ?? [])].filter(
      (input) => input.validity.badInput,
    )
    if (unfinished.length > 0) {
      fail(
        Object.fromEntries(unfinished.map((input) => [input.name, 'Finish the date, or clear it'])),
        null,
      )
      return
    }

    busy.current = true
    setSaving(true)
    try {
      const result = await work()
      if (mounted.current) done(result)
    } catch (error) {
      if (check(error)) return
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
      {messages.map((message, index) => (
        <p key={index}>{message}</p>
      ))}
    </div>
  )
}

/** Waits while a save is on its way: closing the form then would hide what it saved. */
export function CancelButton({ submit, onCancel }: { submit: Submit; onCancel(): void }) {
  return (
    <button type="button" className="button secondary" disabled={submit.saving} onClick={onCancel}>
      Cancel
    </button>
  )
}
