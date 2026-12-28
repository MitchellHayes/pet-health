/** The Access session has ended, so the user has to sign in again. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Your session has expired')
    this.name = 'SessionExpiredError'
  }
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  // An expired session redirects to a login page on another domain. Following
  // that would fail with an error that looks like a network problem.
  const response = await fetch(`/api${path}`, { ...init, redirect: 'manual' })

  if (response.type === 'opaqueredirect' || response.status === 401) {
    throw new SessionExpiredError()
  }
  if (!response.ok) {
    throw new ApiError(response.status, await errorMessage(response))
  }
  if (response.status === 204) {
    return undefined as T
  }
  return (await response.json()) as T
}

/** The server's `detail`, or the status when the body has none, as a proxy's error page won't. */
async function errorMessage(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null)
  if (typeof body === 'object' && body !== null && 'detail' in body && typeof body.detail === 'string') {
    return body.detail
  }
  return `Request failed (${response.status})`
}
