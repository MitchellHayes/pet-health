import { noteAnswer } from './online'
import { makeStore } from './store'
import { VERSION } from './version'

/** Changes whenever the server has saved something. */
export const savedChange = makeStore(0)

/** The Access session has ended, so the user has to sign in again. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has expired')
    this.name = 'SessionExpiredError'
  }
}

/** The request got no answer, or only part of one, as when the phone goes offline. */
export class UnreachableError extends Error {
  constructor(cause?: unknown) {
    super("Can't reach the server. Check your connection.", { cause })
    this.name = 'UnreachableError'
  }
}

export class ApiError extends Error {
  readonly status: number
  /** What to show under each field, by the field's name. Empty unless the server blamed any. */
  readonly fields: Record<string, string>

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
  }
}

/**
 * Whether a change that threw may have been made anyway: the answer was lost or made no sense,
 * or the server failed. A refusal, or an expired session, means it was not.
 */
export function mayHaveHappened(error: unknown): boolean {
  if (error instanceof UnreachableError) return true
  return error instanceof ApiError && (error.status < 400 || error.status >= 500)
}

/** Whether the server refused because of what someone else has saved meanwhile. */
export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409
}

/** The API's answer, if it is a good one. */
async function request(path: string, init?: RequestInit): Promise<Response> {
  // An expired session redirects to a login page on another domain. Following
  // that would fail with an error that looks like a network problem.
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: { ...init?.headers, ...VERSION },
    redirect: 'manual',
  }).catch(
    (error: unknown) => {
      noteAnswer(false)
      throw new UnreachableError(error)
    },
  )
  noteAnswer(true)

  if (response.type === 'opaqueredirect' || response.status === 401) {
    throw new SessionExpiredError()
  }
  if (!response.ok) {
    throw await apiError(response)
  }
  return response
}

/** A file from the API. */
export async function apiBlob(path: string): Promise<Blob> {
  const response = await request(path)
  return response.blob().catch((error: unknown) => {
    throw new UnreachableError(error)
  })
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await request(path, init)
  if (response.status === 204) {
    return undefined as T
  }
  return response.json().catch((error: unknown) => {
    // Only a complete answer is parsed. Otherwise the connection dropped partway.
    if (!(error instanceof SyntaxError)) throw new UnreachableError(error)
    throw new ApiError(
      response.status,
      "The server's answer didn't make sense. Try again in a moment.",
    )
  }) as Promise<T>
}

export async function send<T>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  try {
    if (body === undefined) return await apiFetch<T>(path, { method })
    return await apiFetch<T>(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } finally {
    // Also after a failure, because it may have been saved without an answer.
    savedChange.set(savedChange.get() + 1)
  }
}

/** The field an error is about. One in a list of records has its place in it: `events.0.clinic`. */
function fieldName(loc: (string | number)[]): string {
  return loc[1] === 'events' && loc.length > 3 ? loc.slice(1).join('.') : String(loc.at(-1))
}

type FieldError = { loc: (string | number)[]; msg: string }

/** From the server's `detail`: a message, or a list of field errors. A proxy's error page has none. */
export async function apiError(response: Response): Promise<ApiError> {
  const { status } = response
  const body = (await response.json().catch(() => null)) as {
    detail?: string | FieldError[]
  } | null
  const detail = body?.detail
  if (typeof detail === 'string') return new ApiError(status, detail)

  const fields = Array.isArray(detail)
    ? Object.fromEntries(detail.map(({ loc, msg }) => [fieldName(loc), msg]))
    : {}
  return new ApiError(status, `Request failed (${status})`, fields)
}
