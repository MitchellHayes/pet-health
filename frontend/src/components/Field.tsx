import { cloneElement, type ReactElement, useId } from 'react'

import { longDay, shortDay } from '../dates'
import { StatusMark } from './StatusMark'

type ControlProps = {
  id?: string
  name?: string
  type?: string
  value?: string | number | readonly string[]
  placeholder?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

/** A row with a form control and its label, and its hint and error if it has them. */
export function Field({
  label,
  name,
  error,
  hint,
  describedBy,
  today,
  large = false,
  children,
}: {
  label: string
  name: string
  error?: string
  hint?: string
  /** The id of a hint that is somewhere else on the screen. */
  describedBy?: string
  /** For a date, so that today's can say so. */
  today?: string
  /** For the one number a form is about: in large type, under its label. */
  large?: boolean
  children: ReactElement<ControlProps>
}) {
  const id = useId()
  const described = [describedBy, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')
  const { type, value } = children.props
  const isDate = type === 'date'
  const isTyped = children.type === 'input' && !isDate && type !== 'checkbox'
  const control = cloneElement(children, {
    id,
    name,
    ...((isTyped || children.type === 'textarea') && { placeholder: large ? '0.0' : 'Add' }),
    'aria-describedby': described || undefined,
    'aria-invalid': error ? true : undefined,
  })

  return (
    <div className={large ? 'field large' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {type === 'checkbox' || children.type === 'textarea' || large ? (
        control
      ) : (
        <div className="value" data-date={isDate ? inWords(String(value ?? ''), today) : undefined}>
          {control}
          <svg className="chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6 3 L11 8 L6 13" />
          </svg>
        </div>
      )}
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="error" role="alert">
          <StatusMark status="overdue" size={16} />
          <span>{error}</span>
        </p>
      )}
    </div>
  )
}

/**
 * Browsers write a date their own way, and an empty one as nothing or as `mm/dd/yyyy`. The style
 * sheet puts these words in its place until it has focus. A screen reader reads the control.
 */
function inWords(day: string, today?: string): string {
  if (!day) return 'Add date'
  return day === today ? `Today, ${shortDay(day)}` : longDay(day)
}
