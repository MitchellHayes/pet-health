import { useCallback, useEffect, useState } from 'react'

import { ApiError, apiBlob, apiError, apiFetch, SessionExpiredError, UnreachableError } from './api'
import { useSession } from './session'
import type { DocumentInfo } from './types'

/** The largest file the server takes, in bytes. */
export const MAX_SIZE = 25 * 1024 * 1024

export const TOO_BIG = 'Files can be up to 25 MB'

/** Where the picture of a page is, counted from 1. */
export const pagePath = (id: number, page: number) => `/documents/${id}/pages/${page}`

/** Where the file itself is, as it was uploaded. */
export const originalPath = (id: number) => `/documents/${id}/file`

/** Where a dog's summary PDF is. */
export const summaryPath = (dogId: number) => `/dogs/${dogId}/vaccine-summary.pdf`

/**
 * Uploads a file for a dog. `onProgress` hears how much of it has been sent, from 0 to 1.
 * It isn't a `fetch`, which can't say that.
 */
export async function upload(
  file: File,
  dogId: number,
  onProgress: (part: number) => void,
  signal: AbortSignal,
): Promise<DocumentInfo> {
  if (file.size > MAX_SIZE) throw new ApiError(413, TOO_BIG)
  // The end of a long name says what kind of file it is.
  const name = file.name.trim().slice(-255) || 'File'
  const answer = await new Promise<Response | null>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', `/api/documents?${new URLSearchParams({ dog_id: String(dogId), name })}`)
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total)
    }
    request.onload = () => resolve(new Response(request.responseText, { status: request.status }))
    request.onerror = () => resolve(null)
    request.onabort = () => reject(new DOMException('Cancelled', 'AbortError'))
    signal.addEventListener('abort', () => request.abort(), { once: true })
    request.send(file)
  })
  if (answer === null) {
    // An expired session looks the same here: it leads to a login page on another domain, which
    // this kind of request can't tell from having no connection. Any other request can.
    await apiFetch('/me')
    throw new UnreachableError()
  }
  if (answer.status === 401) throw new SessionExpiredError()
  if (!answer.ok) throw await apiError(answer)
  return (await answer.json()) as DocumentInfo
}

type Loaded = { path: string; blob?: Blob; url?: string; error?: Error }

/** A file from the API, and an address to show it from for as long as the component is there. */
export function useFile(path: string | null): {
  blob?: Blob
  url?: string
  error?: Error
  reload(): void
} {
  const { check } = useSession()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    if (path === null) return
    let isCurrent = true
    let url: string | undefined
    apiBlob(path).then(
      (blob) => {
        if (!isCurrent) return
        url = URL.createObjectURL(blob)
        setLoaded({ path, blob, url })
      },
      (error: Error) => {
        if (!isCurrent) return
        check(error)
        setLoaded({ path, error })
      },
    )
    return () => {
      isCurrent = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, tries, check])

  const reload = useCallback(() => {
    setLoaded(null)
    setTries((count) => count + 1)
  }, [])
  const current = loaded?.path === path ? loaded : null
  return { blob: current?.blob, url: current?.url, error: current?.error, reload }
}
