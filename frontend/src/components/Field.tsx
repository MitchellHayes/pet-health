import { cloneElement, type ReactElement, useId } from 'react'

type ControlProps = {
  id?: string
  name?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** A form control with its label, and its hint and error if it has them. */
export function Field({
  label,
  name,
  error,
  hint,
  describedBy,
  children,
}: {
  label: string
  name: string
  error?: string
  hint?: string
  /** The id of a hint that is somewhere else on the screen. */
  describedBy?: string
  children: ReactElement<ControlProps>
}) {
  const id = useId()
  const described = [describedBy, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, {
        id,
        name,
        'aria-describedby': described || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
