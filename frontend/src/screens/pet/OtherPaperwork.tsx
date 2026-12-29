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
    <section aria-labelledby="paperwork">
      <h2 id="paperwork">Other paperwork</h2>
      <ul className="files">
        {documents.map((each) => (
          <li key={each.id}>
            <Link to={`/documents/${each.id}`} className="file">
              <Thumbnail id={each.id} />
              <span className="file-words">
                <span className="visually-hidden">View </span>
                <strong>{each.original_name}</strong>{' '}
                <span className="muted">Added {longDate(each.created_at)}</span>
              </span>
            </Link>
            <button
              type="button"
              className="icon-button"
              aria-label={`Delete ${each.original_name}`}
              disabled={deleting || !online}
              onClick={() => setAsking(each)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M5 7 H19 M9.5 7 V4.5 H14.5 V7 M7 7 L8 20 H16 L17 7" />
              </svg>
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
