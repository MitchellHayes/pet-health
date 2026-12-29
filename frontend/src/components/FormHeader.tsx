import { Link } from 'react-router'

import { Heading } from './Heading'

/** The top of a form for something new: what it is for, and a way out if there is one. */
export function NewHeader({ title, closeTo }: { title: string; closeTo?: string }) {
  return (
    <div className="form-header new">
      <Heading title={title} />
      {closeTo !== undefined && (
        <Link to={closeTo} className="back" aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6 L18 18 M18 6 L6 18" />
          </svg>
        </Link>
      )}
    </div>
  )
}

/** The top of a form for something that is there already, with a line about it if there is one. */
export function EditHeader({
  title,
  note,
  backTo,
  backState,
  backLabel,
}: {
  title: string
  note?: string
  backTo: string
  backState?: unknown
  backLabel: string
}) {
  return (
    <div className="form-header">
      <Link to={backTo} state={backState} className="back" aria-label={backLabel}>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 5 L8 12 L15 19" />
        </svg>
      </Link>
      <div>
        <Heading title={title} />
        {note && <p className="muted">{note}</p>}
      </div>
    </div>
  )
}
