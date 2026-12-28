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

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  // An expired session redirects to a login page on another domain. Following
  // that would fail with an error that looks like a network problem.
  const response = await fetch(`/api${path}`, { ...init, redirect: 'manual' }).catch(
    (error: unknown) => {
      throw new UnreachableError(error)
    },
  )

  if (response.type === 'opaqueredirect' || response.status === 401) {
    throw new SessionExpiredError()
  }
  if (!response.ok) {
    throw await apiError(response)
  }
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

export function send<T>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  if (body === undefined) return apiFetch<T>(path, { method })
  return apiFetch<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

type FieldError = { loc: (string | number)[]; msg: string }

/** From the server's `detail`: a message, or a list of field errors. A proxy's error page has none. */
async function apiError(response: Response): Promise<ApiError> {
  const { status } = response
  const body = (await response.json().catch(() => null)) as {
    detail?: string | FieldError[]
  } | null
  const detail = body?.detail
  if (typeof detail === 'string') return new ApiError(status, detail)

  const fields = Array.isArray(detail)
    ? Object.fromEntries(detail.map(({ loc, msg }) => [String(loc.at(-1)), msg]))
    : {}
  return new ApiError(status, `Request failed (${status})`, fields)
}
