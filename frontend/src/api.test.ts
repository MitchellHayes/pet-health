import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiFetch, SessionExpiredError } from './api'

function stubFetch(response: Response) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetch)
  return fetch
}

/** What the browser hands back for a redirect that wasn't followed. Node can't build one. */
function opaqueRedirect(): Response {
  return Object.defineProperties(new Response(null), {
    type: { value: 'opaqueredirect' },
    status: { value: 0 },
    ok: { value: false },
  })
}

function failure(path: string): Promise<unknown> {
  return apiFetch(path).then(
    () => expect.fail('the request should have failed'),
    (error: unknown) => error,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiFetch', () => {
  it('calls the API path without following redirects', async () => {
    const fetch = stubFetch(Response.json({ email: 'a@example.com' }))

    await expect(apiFetch('/me')).resolves.toEqual({ email: 'a@example.com' })

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/me', { redirect: 'manual' })
  })

  it('treats a redirect as an expired session', async () => {
    stubFetch(opaqueRedirect())

    expect(await failure('/me')).toBeInstanceOf(SessionExpiredError)
  })

  it('treats a 401 as an expired session', async () => {
    stubFetch(Response.json({ detail: 'Not signed in' }, { status: 401 }))

    expect(await failure('/me')).toBeInstanceOf(SessionExpiredError)
  })

  it("reports an error with its status and the server's detail", async () => {
    const detail = "Can't check sign-in right now"
    stubFetch(Response.json({ detail }, { status: 503 }))

    const error = await failure('/me')

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 503, message: detail })
  })

  it('reports the status when the error body is not JSON', async () => {
    stubFetch(new Response('<html>Bad gateway</html>', { status: 502 }))

    const error = await failure('/me')

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 502, message: 'Request failed (502)' })
  })

  it('returns undefined for an empty 204 response', async () => {
    stubFetch(new Response(null, { status: 204 }))

    await expect(apiFetch('/me')).resolves.toBeUndefined()
  })
})
