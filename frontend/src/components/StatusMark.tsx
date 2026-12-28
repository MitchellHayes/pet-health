import type { ReactNode } from 'react'

import type { Status } from '../types'

/** A status as a shape. It is decoration: the words for the status belong next to it. */
export function StatusMark({ status, size = 28 }: { status: Status; size?: number }) {
  return (
    <svg
      className={`status-mark ${status}`}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      aria-hidden="true"
    >
      {SHAPES[status]}
    </svg>
  )
}

const SHAPES: Record<Status, ReactNode> = {
  overdue: (
    <>
      <path className="solid" d="M14 3 L26 24 H2Z" />
      <path className="cut" d="M14 11 V17 M14 21 V21.1" />
    </>
  ),
  due_soon: (
    <>
      <circle cx="14" cy="14" r="11" />
      <path d="M14 8 V14 L18 17" />
    </>
  ),
  current: (
    <>
      <circle cx="14" cy="14" r="11" />
      <path d="M8.5 14.5 L12.5 18 L19.5 10.5" />
    </>
  ),
  date_needed: (
    <>
      <circle cx="14" cy="14" r="11" />
      <path d="M10.5 11 Q10.5 7.5 14 7.5 Q17.5 7.5 17.5 10.8 Q17.5 13 14 14.5 V16.5 M14 20.5 V20.6" />
    </>
  ),
  not_given: <circle cx="14" cy="14" r="11" />,
}
