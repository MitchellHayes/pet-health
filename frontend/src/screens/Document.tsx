import { Link, useParams } from 'react-router'

import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { Pages } from '../components/Pages'
import { ShareButton } from '../components/ShareButton'
import { ApiError } from '../api'
import { useFile } from '../files'
import { originalPath } from '../paths'
import type { DocumentInfo } from '../types'
import { filesOf, useSavedProof } from '../proofStore'
import { useLoad } from '../useLoad'
import { SeeDogs } from './Missing'

/** A file that was uploaded: its pages, and a way to share it as it was. */
export function Document() {
  const { id } = useParams()
  const answer = useLoad<DocumentInfo>(`/documents/${id}`)
  const { copy } = useSavedProof()
  // Paperwork behind the proof is on the phone too, and never changes.
  const saved = Object.values(copy?.proofs ?? {})
    .flatMap(filesOf)
    .find((file) => String(file.id) === id)
  const data = answer.data ?? saved
  const { reload } = answer
  const error = answer.error instanceof ApiError || !data ? answer.error : undefined
  const original = useFile(data ? originalPath(data.id) : null)

  if (error instanceof ApiError && [404, 422].includes(error.status)) {
    return (
      <>
        <Heading title="That file no longer exists" />
        <SeeDogs />
      </>
    )
  }
  return (
    <>
      <div className="screen-title">
        <Link to={data ? `/dogs/${data.dog_id}` : '/dogs'} className="back" aria-label="Back to the dog">
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5 L8 12 L15 19" />
          </svg>
        </Link>
        <Heading title={data?.original_name ?? 'Paperwork'} />
      </div>
      {error && <LoadError error={error} reload={reload} />}
      {data && (
        <>
          <Pages document={data} />
          <Link to={`/documents/${data.id}/log`} className="button">
            Log vaccines from this page
          </Link>
          <ShareButton
            files={original.blob && [{ blob: original.blob, name: data.original_name }]}
            label="Share original"
          />
          {original.error && (
            <div className="card">
              <p role="alert">Couldn't load the original. {original.error.message}</p>
              <button type="button" className="button" onClick={original.reload}>
                Try again
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
