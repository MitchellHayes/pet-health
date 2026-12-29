import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiFetch, send, SessionExpiredError, UnreachableError } from './api'
import { VERSION } from './version'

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

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/me', { headers: VERSION, redirect: 'manual' })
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

  it('says the server is out of reach when the connection drops partway', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"email":'))
        controller.error(new TypeError('network error'))
      },
    })
    stubFetch(new Response(body))

    const error = await failure('/me')

    expect(error).toBeInstanceOf(UnreachableError)
    expect(error).toMatchObject({ message: "Can't reach the server. Check your connection." })
  })

  it('explains an answer that is not JSON', async () => {
    stubFetch(new Response('<html>Welcome</html>'))

    const error = await failure('/me')

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 200,
      message: "The server's answer didn't make sense. Try again in a moment.",
    })
  })

  it('returns undefined for an empty 204 response', async () => {
    stubFetch(new Response(null, { status: 204 }))

    await expect(apiFetch('/me')).resolves.toBeUndefined()
  })

  it("keeps each field's error from a 422, by the field's name", async () => {
    const detail = [
      { type: 'string_too_short', loc: ['body', 'name'], msg: 'Fill this in' },
      { type: 'date_parsing', loc: ['body', 'birth_date'], msg: "That date doesn't exist" },
    ]
    stubFetch(Response.json({ detail }, { status: 422 }))

    const error = await failure('/pets')

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 422,
      fields: { name: 'Fill this in', birth_date: "That date doesn't exist" },
    })
  })

  it('has no field errors when the detail is one message', async () => {
    stubFetch(Response.json({ detail: 'That pet no longer exists' }, { status: 404 }))

    expect(await failure('/pets/1')).toMatchObject({
      message: 'That pet no longer exists',
      fields: {},
    })
  })

  it('says so when the server is out of reach', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const error = await failure('/me')

    expect(error).toBeInstanceOf(UnreachableError)
    expect(error).toMatchObject({ message: "Can't reach the server. Check your connection." })
  })
})

describe('send', () => {
  it('sends the body as JSON', async () => {
    const fetch = stubFetch(Response.json({ id: 1 }, { status: 201 }))

    await expect(send('POST', '/pets', { name: 'Rex' })).resolves.toEqual({ id: 1 })

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/pets', {
      method: 'POST',
      headers: { ...VERSION, 'Content-Type': 'application/json' },
      body: '{"name":"Rex"}',
      redirect: 'manual',
    })
  })

  it('sends no body when there is none', async () => {
    const fetch = stubFetch(new Response(null, { status: 204 }))

    await send('DELETE', '/pets/1')

    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/pets/1', {
      method: 'DELETE',
      headers: VERSION,
      redirect: 'manual',
    })
  })
})
