import { useFile } from '../files'
import { originalPath, pagePath } from '../paths'
import type { DocumentInfo } from '../types'
import { Modal } from './Modal'
import { ShareButton } from './ShareButton'

type Shown = Pick<DocumentInfo, 'id' | 'original_name' | 'pages' | 'images'>

/** Every page of a file that has a picture, from top to bottom. */
export function Pages({ document }: { document: Shown }) {
  const { pages, images } = document
  return (
    <div className="pages">
      {images < pages && (
        <p>
          Showing {images} of {pages} pages. Share the original to see them all.
        </p>
      )}
      {Array.from({ length: images }, (_, index) => (
        <Page key={index} document={document} number={index + 1} />
      ))}
    </div>
  )
}

function Page({ document, number }: { document: Shown; number: number }) {
  const { url, error, reload } = useFile(pagePath(document.id, number))
  if (error) {
    return (
      <div className="card">
        <p role="alert">
          Couldn't show page {number}. {error.message}
        </p>
        <button type="button" className="button secondary" onClick={reload}>
          Try again
        </button>
      </div>
    )
  }
  if (!url) return <p className="page-waiting muted">Loading page {number}…</p>
  return <img src={url} alt={`Page ${number} of ${document.original_name}`} />
}

/** The first page, small. It is decoration: the file's name belongs next to it. */
export function Thumbnail({ id }: { id: number }) {
  const { url } = useFile(pagePath(id, 1))
  return <span className="thumbnail">{url && <img src={url} alt="" />}</span>
}

/** The pages over a form, which would be lost by going to a screen of their own. */
export function PagesDialog({
  document,
  onClose,
  canShare = false,
}: {
  document: Shown
  onClose(): void
  canShare?: boolean
}) {
  const original = useFile(canShare ? originalPath(document.id) : null)
  return (
    <Modal title={document.original_name} className="pages-dialog" onCancel={onClose}>
      <button type="button" className="button secondary" onClick={onClose}>
        Close
      </button>
      <Pages document={document} />
      {canShare && (
        <ShareButton
          files={original.blob && [{ blob: original.blob, name: document.original_name }]}
          label="Share original"
        />
      )}
    </Modal>
  )
}
