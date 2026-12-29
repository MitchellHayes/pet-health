import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** A row that opens the record's own screen, and its file if it has one. */
export function Row({
  to,
  title,
  paperwork,
  children,
}: {
  to: string
  title: string
  paperwork?: number | null
  children: ReactNode
}) {
  return (
    <li className={paperwork ? 'with-button' : undefined}>
      <Link to={to} className="row-link">
        <strong>{title}</strong>
        {children && <span className="muted">{children}</span>}
      </Link>
      {paperwork && (
        <Link to={`/documents/${paperwork}`} className="button secondary">
          Paperwork<span className="visually-hidden"> for {title}</span>
        </Link>
      )}
    </li>
  )
}
