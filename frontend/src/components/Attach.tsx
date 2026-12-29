import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { ApiError, SessionExpiredError } from '../api'
import { longDate } from '../dates'
import { MAX_SIZE, TOO_BIG, upload } from '../files'
import { useOnline } from '../online'
import { useSession } from '../session'
import type { DocumentInfo } from '../types'
import { useLoad } from '../useLoad'
import { Chevron } from './Chevron'
import { useMessage } from './Message'
import { PagesDialog, Thumbnail } from './Pages'
import { StatusMark } from './StatusMark'

/** The part of a form's values that is about its file. */
export type FileValues = {
  document: DocumentInfo | null
  /** Whether this form uploaded it, so that Undo may delete it. */
  uploaded: boolean
}

/** The file of a saved record, or none for a new one. */
export const fileOf = (record?: { document: DocumentInfo | null }): FileValues => ({
  document: record?.document ?? null,
  uploaded: false,
})

type Upload = { file: File; part: number; error?: Error }

/**
 * Attaches a photo or PDF to what a form is about. It is uploaded as soon as it is picked, so
 * that saving stays fast and loading the page again doesn't lose it.
 */
export function Attach({
  dogId,
  value,
  onChange,
  onBusy,
  children,
}: {
  dogId: number
  value: FileValues
  onChange(next: FileValues): void
  /** Hears when an upload starts and ends. Saving has to wait for it. */
  onBusy(busy: boolean): void
  /** What else can be done with the attached file. */
  children?: ReactNode
}) {
  const { document: attached } = value
  const [current, setCurrent] = useState<Upload | null>(null)
  const [viewing, setViewing] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const { check } = useSession()
  const message = useMessage()
  const online = useOnline()
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const abort = useRef<AbortController | null>(null)
  const listId = useId()
  // An upload ends long after it began, when the form may hold more than it did then.
  const change = useRef(onChange)
  useLayoutEffect(() => {
    change.current = onChange
  })
  const isUploading = current !== null && !current.error
  const { data } = useLoad<DocumentInfo[]>(attached ? null : `/documents?dog_id=${dogId}`)
  const others = data ?? []

  useEffect(() => {
    if (!isUploading) return
    onBusy(true)
    return () => onBusy(false)
    // `onBusy` may be a new function each time, which changes nothing.
  }, [isUploading])

  // What is still on its way belongs to this dog and this form.
  useEffect(() => {
    return () => {
      abort.current?.abort()
      setCurrent(null)
      setChoosing(false)
    }
  }, [dogId])

  // One dog's paperwork must not be saved for the other. Before the screen is drawn, so that
  // nobody sees or saves it.
  useLayoutEffect(() => {
    if (!attached || attached.dog_id === dogId) return
    change.current({ document: null, uploaded: false })
    message.show('The attached file was removed, because it belongs to the other dog.')
  }, [attached, dogId, message])

  // What was pressed goes away when this changes, and focus would be lost with it.
  const view = attached ? 'attached' : isUploading ? 'uploading' : current ? 'failed' : 'empty'
  const shownView = useRef(view)
  useEffect(() => {
    if (shownView.current === view) return
    shownView.current = view
    if (document.activeElement === document.body) box.current?.querySelector('button')?.focus()
  }, [view])

  async function start(file: File) {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    if (file.size > MAX_SIZE) return setCurrent({ file, part: 0, error: new ApiError(413, TOO_BIG) })
    setCurrent({ file, part: 0 })
    setChoosing(false)
    try {
      const uploaded = await upload(
        file,
        dogId,
        (part) => !controller.signal.aborted && setCurrent({ file, part }),
        controller.signal,
      )
      if (controller.signal.aborted) return
      change.current({ document: uploaded, uploaded: true })
      setCurrent(null)
    } catch (error) {
      if (controller.signal.aborted) return
      setCurrent({ file, part: 0, error: error as Error })
      check(error)
    }
  }

  function cancel() {
    abort.current?.abort()
    setCurrent(null)
  }

  return (
    <div ref={box} className="attach" role="group" aria-label="Paperwork">
      {/* On a phone this offers the camera, the photo library and files. */}
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(event) => {
          // This one is not a value of the form around it.
          event.stopPropagation()
          const file = event.target.files?.[0]
          // So that picking the same file again counts as a change.
          event.target.value = ''
          if (file) void start(file)
        }}
      />
      <p className="visually-hidden" aria-live="polite">
        {attached ? `${attached.original_name} is attached` : isUploading ? 'Uploading' : ''}
      </p>
      {attached ? (
        <div className="attached">
          <Thumbnail id={attached.id} />
          <div>
            <strong>{attached.original_name}</strong>
            <button type="button" className="button quiet" onClick={() => setViewing(true)}>
              View
            </button>
          </div>
          <button
            type="button"
            className="remove"
            aria-label={`Remove ${attached.original_name}`}
            onClick={() => onChange({ document: null, uploaded: false })}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6 L18 18 M18 6 L6 18" />
            </svg>
          </button>
        </div>
      ) : isUploading ? (
        <div className="uploading">
          <p>
            Uploading… <span className="muted">{current.file.name}</span>
          </p>
          <progress aria-label={`Uploading ${current.file.name}`} value={current.part} />
          <button type="button" className="button secondary" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          {current?.error && (
            <div className="problem" role="alert">
              <StatusMark status="overdue" size={18} />
              <p>
                {current.file.name} wasn't attached.{' '}
                {current.error instanceof SessionExpiredError
                  ? 'Sign in again, then attach it once more.'
                  : current.error.message}
              </p>
            </div>
          )}
          {current?.error && canRetry(current.error) && (
            <button
              type="button"
              className="button secondary"
              disabled={!online}
              onClick={() => void start(current.file)}
            >
              Try again
            </button>
          )}
          <button
            type="button"
            className="add-paperwork"
            disabled={!online}
            onClick={() => input.current!.click()}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 8 V5 Q4 4 5 4 H8 M16 4 H19 Q20 4 20 5 V8 M20 16 V19 Q20 20 19 20 H16 M8 20 H5 Q4 20 4 19 V16 M8.5 9 H15.5 M8.5 12 H15.5 M8.5 15 H12.5" />
            </svg>
            <span>
              <strong>{current?.error ? 'Choose another file' : 'Add the paperwork'}</strong>
              {!current?.error && ' '}
              {!current?.error && <span className="muted">Photo, scan or PDF</span>}
            </span>
            <Chevron />
          </button>
          {others.length > 0 && (
            <button
              type="button"
              className="button quiet choose-file"
              aria-expanded={choosing}
              aria-controls={choosing ? listId : undefined}
              onClick={() => setChoosing(!choosing)}
            >
              Use a file already uploaded
            </button>
          )}
          {choosing && (
            <ul id={listId} className="rows file-choices">
              {others.map((each) => (
                <li key={each.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setChoosing(false)
                      setCurrent(null)
                      onChange({ document: each, uploaded: false })
                    }}
                  >
                    <Thumbnail id={each.id} />
                    <span>
                      <strong>{each.original_name}</strong>
                      <span className="muted">Added {longDate(each.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {attached && children}
      {viewing && attached && <PagesDialog document={attached} onClose={() => setViewing(false)} />}
    </div>
  )
}

/** Whether the same file might be taken next time. */
function canRetry(error: Error): boolean {
  if (error instanceof SessionExpiredError) return false
  return !(error instanceof ApiError) || error.status >= 500 || error.status === 400
}
