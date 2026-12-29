import { Link, useLocation, useParams } from 'react-router'

import { EditHeader } from '../components/FormHeader'
import { Heading } from '../components/Heading'
import { LoadError } from '../components/LoadError'
import { Pages } from '../components/Pages'
import { ShareButton } from '../components/ShareButton'
import { ApiError } from '../api'
import { useFile } from '../files'
import { cameFrom } from '../forms/openedFrom'
import { originalPath } from '../paths'
import type { DocumentInfo, Today } from '../types'
import { filesOf, useSavedProof } from '../proofStore'
import { useLoad } from '../useLoad'
import { count } from '../words'
import { SeePets } from './Missing'

/** A file that was uploaded: its pages, and a way to share it as it was. */
export function Document() {
  const { id } = useParams()
  const from = cameFrom(useLocation().state)
  const answer = useLoad<DocumentInfo>(`/documents/${id}`)
  const { copy } = useSavedProof()
  // Paperwork behind the proof is on the phone too, and never changes.
  const saved = Object.values(copy?.proofs ?? {})
    .flatMap(filesOf)
    .find((file) => String(file.id) === id)
  const data = answer.data ?? saved
  // The file only knows its pet's number.
  const { data: today } = useLoad<Today>('/today')
  const pet = [...(today?.pets ?? []), ...(copy?.pets ?? [])].find((each) => each.id === data?.pet_id)
  const { reload } = answer
  const error = answer.error instanceof ApiError || !data ? answer.error : undefined
  const original = useFile(data ? originalPath(data.id) : null)

  if (error instanceof ApiError && [404, 422].includes(error.status)) {
    return (
      <>
        <Heading title="That file no longer exists" />
        <SeePets />
      </>
    )
  }
  return (
    <>
      <EditHeader
        title={data?.original_name ?? 'Paperwork'}
        note={data && [pet?.name, count(data.pages, 'page')].filter(Boolean).join(', ')}
        backTo={from?.to ?? (data ? `/pets/${data.pet_id}` : '/pets')}
        backState={from?.state}
        backLabel={from ? 'Back to the history' : 'Back to the pet'}
      />
      {error && <LoadError error={error} reload={reload} />}
      {data && (
        <>
          <Pages document={data} />
          <div className="file-actions">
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
                <button type="button" className="button secondary" onClick={original.reload}>
                  Try again
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </>
  )
}
