import { useState } from 'react'
import { Link } from 'react-router'

import { ApiError, mayHaveHappened, send } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { focusHeading } from '../../components/Heading'
import { useMessage } from '../../components/Message'
import { Thumbnail } from '../../components/Pages'
import { longDate } from '../../dates'
import { useOnline } from '../../online'
import { useSession } from '../../session'
import type { DocumentInfo } from '../../types'
import { reloadShown } from '../../useLoad'

/** Files that were kept when their records were deleted. Nothing else leads to them. */
export function OtherPaperwork({ documents }: { documents: DocumentInfo[] }) {
  const message = useMessage()
  const { check } = useSession()
  const [asking, setAsking] = useState<DocumentInfo | null>(null)
  const [deleting, setDeleting] = useState(false)
  const online = useOnline()

  async function remove({ id, original_name: name }: DocumentInfo) {
    setAsking(null)
    setDeleting(true)
    let problem: unknown
    try {
      await send('DELETE', `/documents/${id}`)
    } catch (error) {
      // Already gone is what was wanted.
      if (!(error instanceof ApiError && error.status === 404)) problem = error
    }
    await reloadShown()
    setDeleting(false)
    if (document.activeElement === document.body) focusHeading()
    message.show(
      problem === undefined
        ? `Deleted ${name}`
        : mayHaveHappened(problem)
          ? `Couldn't confirm ${name} was deleted`
          : `${name} wasn't deleted`,
    )
    // Last, so that the notice takes focus.
    check(problem)
  }

  if (documents.length === 0) return null
  return (
    <section className="card" aria-labelledby="paperwork">
      <h2 id="paperwork">Other paperwork</h2>
      <ul className="rows">
        {documents.map((each) => (
          <li key={each.id} className="with-button">
            <Thumbnail id={each.id} />
            <div className="row-link">
              <span className="file-name">{each.original_name}</span>
              <span className="muted">Added {longDate(each.created_at)}</span>
            </div>
            <Link
              to={`/documents/${each.id}`}
              className="button secondary"
              aria-label={`View ${each.original_name}`}
            >
              View
            </Link>
            <button
              type="button"
              className="button quiet"
              aria-label={`Delete ${each.original_name}`}
              disabled={deleting || !online}
              onClick={() => setAsking(each)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      {asking && (
        <ConfirmDialog
          title="Delete this file?"
          text={`${asking.original_name} can't be brought back.`}
          confirmLabel="Delete"
          onConfirm={() => void remove(asking)}
          onCancel={() => setAsking(null)}
        />
      )}
    </section>
  )
}
