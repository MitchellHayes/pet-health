// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UnreachableError } from './api'
import { render } from './testing'
import { useLoad } from './useLoad'

/** Each request waits here until the test answers it. */
let requests: { url: string; answer(value: unknown): void; fail(): void }[]
let loaded: ReturnType<typeof useLoad<string>>
let unmount: () => Promise<void>

function Probe({ path }: { path: string }) {
  loaded = useLoad<string>(path)
  return null
}

beforeEach(async () => {
  requests = []
  vi.stubGlobal(
    'fetch',
    (url: string, init?: RequestInit) =>
      // A request that fails makes the app look whether the server is there at all.
      url === '/api/me' ||
      new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason as Error))
        requests.push({
          url,
          answer: (value) => resolve(Response.json(value)),
          fail: () => reject(new TypeError('Failed to fetch')),
        })
      }),
  )
  unmount = await render(<Probe path="/pets" />)
})

afterEach(async () => {
  await unmount()
  vi.unstubAllGlobals()
})

it('gives the answer', async () => {
  expect(loaded).toMatchObject({ data: undefined, error: undefined })

  await act(async () => requests[0].answer('first'))

  expect(requests.map(({ url }) => url)).toEqual(['/api/pets'])
  expect(loaded).toMatchObject({ data: 'first', error: undefined })
})

it('ignores an answer that a newer request has overtaken', async () => {
  let reloaded: Promise<string | undefined>
  await act(async () => {
    reloaded = loaded.reload()
  })

  await act(async () => requests[1].answer('newer'))
  await act(async () => requests[0].answer('older'))

  await expect(reloaded!).resolves.toBe('newer')
  expect(loaded.data).toBe('newer')
})

it('keeps what it had when a reload fails, and drops the error once one works', async () => {
  await act(async () => requests[0].answer('first'))

  await act(async () => {
    void loaded.reload()
    requests[1].fail()
  })
  expect(loaded.data).toBe('first')
  expect(loaded.error).toBeInstanceOf(UnreachableError)

  await act(async () => {
    void loaded.reload()
    requests[2].answer('second')
  })
  expect(loaded).toMatchObject({ data: 'second', error: undefined })
})

it('reloads when the page becomes visible, but not when it is hidden', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get')

  visibility.mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  expect(requests).toHaveLength(1)

  visibility.mockReturnValue('visible')
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(requests).toHaveLength(2)
})

describe('a request that is never answered', () => {
  // Again, because the first one started before the clock was replaced.
  beforeEach(async () => {
    await unmount()
    requests = []
    vi.useFakeTimers()
    unmount = await render(<Probe path="/pets" />)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))

  it('is asked again, once', async () => {
    await wait(7)
    expect(requests).toHaveLength(1)
    await wait(2)
    expect(requests).toHaveLength(2)

    await act(async () => requests[1].answer('second try'))

    expect(loaded).toMatchObject({ data: 'second try', error: undefined })
    await wait(60)
    expect(requests).toHaveLength(2)
  })

  it('ends in an error when the second one is lost too', async () => {
    await wait(9)
    expect(loaded.error).toBeUndefined()
    await wait(21)

    expect(requests).toHaveLength(2)
    expect(loaded.error).toBeInstanceOf(UnreachableError)
  })

  it('is not asked again by a screen that has gone', async () => {
    await unmount()
    await wait(60)
    expect(requests).toHaveLength(1)
  })
})

it('does not ask again after a failure that came at once', async () => {
  await act(async () => requests[0].fail())

  expect(requests).toHaveLength(1)
  expect(loaded.error).toBeInstanceOf(UnreachableError)
})
