import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { SessionExpiredError, UnreachableError } from './api'
import { markGiven } from './markGiven'
import type { Entry, Today } from './types'

const entry: Entry = {
  kind: 'med',
  name: 'Chew',
  due: '2030-03-05',
  days: 4,
  items: [
    { id: 11, dog_id: 1, dog_name: 'Takumi', suggested_next_due: '2030-04-01' },
    { id: 12, dog_id: 2, dog_name: 'Enzo', suggested_next_due: '2030-04-01' },
  ],
}

/** What the server says when asked again. */
let fresh: Today
let posted: unknown[]
/** Items whose post fails, and how `/today` fails if it does. */
let refused: Map<number, () => Response>
let today: () => Response

const offline = () => {
  throw new TypeError('Failed to fetch')
}
const expired = () => new Response(null, { status: 401 })

function answer(change: Partial<Today> = {}): Today {
  return {
    today: '2030-03-01',
    headline: '',
    dogs: [],
    overdue: [],
    needs_date: [],
    upcoming: [entry],
    next_later: null,
    ...change,
  }
}

beforeEach(() => {
  fresh = answer()
  posted = []
  refused = new Map()
  today = () => Response.json(fresh)
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/today') return today()
    expect([url, init?.method]).toEqual(['/api/care-events', 'POST'])
    const body = JSON.parse(init!.body as string)
    posted.push(body)
    const refusal = refused.get(body.care_item_id)
    if (refusal) return refusal()
    return Response.json({ id: 100 + body.care_item_id, ...body }, { status: 201 })
  })
})

afterEach(() => vi.unstubAllGlobals())

it('logs one event for each dog, dated by the server', async () => {
  const outcome = await markGiven(entry)

  expect(outcome.result).toBe('logged')
  expect(outcome.events.map((event) => event.id)).toEqual([111, 112])
  expect(outcome.failed).toEqual([])
  expect(posted).toEqual([
    { care_item_id: 11, given_on: '2030-03-01', next_due_as_printed: '2030-04-01' },
    { care_item_id: 12, given_on: '2030-03-01', next_due_as_printed: '2030-04-01' },
  ])
})

it('sends the next date exactly as the server now suggests it, not as the screen had it', async () => {
  const items = entry.items.map((item) => ({ ...item, suggested_next_due: '2030-04-17' }))
  fresh = answer({ today: '2030-03-02', upcoming: [{ ...entry, items }] })

  await markGiven(entry)

  expect(posted).toEqual([
    { care_item_id: 11, given_on: '2030-03-02', next_due_as_printed: '2030-04-17' },
    { care_item_id: 12, given_on: '2030-03-02', next_due_as_printed: '2030-04-17' },
  ])
})

it('finds the entry among the overdue ones too', async () => {
  fresh = answer({ upcoming: [], overdue: [entry] })

  expect((await markGiven(entry)).result).toBe('logged')
})

it.each<[string, Partial<Entry>]>([
  ['its due date moved', { due: '2030-04-05' }],
  ['one dog was logged', { items: [entry.items[1]] }],
  ['it was renamed', { name: 'Tablet' }],
  [
    'it no longer repeats',
    { items: entry.items.map((item) => ({ ...item, suggested_next_due: null })) },
  ],
])('logs nothing when %s', async (_, change) => {
  fresh = answer({ upcoming: [{ ...entry, ...change }] })

  const outcome = await markGiven(entry)

  expect(outcome).toEqual({ result: 'changed', events: [], failed: [] })
  expect(posted).toEqual([])
})

it('keeps what was saved when the second dog fails', async () => {
  refused.set(12, offline)

  const outcome = await markGiven(entry)

  expect(outcome.result).toBe('partial')
  expect(outcome.events.map((event) => event.id)).toEqual([111])
  expect(outcome.failed).toEqual(['Enzo'])
  expect(outcome.error).toBeInstanceOf(UnreachableError)
})

it('still tries the second dog when the first fails', async () => {
  refused.set(11, offline)

  const outcome = await markGiven(entry)

  expect(outcome.result).toBe('partial')
  expect(outcome.events.map((event) => event.id)).toEqual([112])
  expect(outcome.failed).toEqual(['Takumi'])
})

it('keeps what was saved when the session expires partway', async () => {
  refused.set(12, expired)

  const outcome = await markGiven(entry)

  expect(outcome.events.map((event) => event.id)).toEqual([111])
  expect(outcome.error).toBeInstanceOf(SessionExpiredError)
})

it('fails when nothing was saved', async () => {
  refused.set(11, offline)
  refused.set(12, offline)

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'failed', events: [], failed: ['Takumi', 'Enzo'] })
})

it('posts nothing when it cannot ask again', async () => {
  today = offline

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'failed', events: [], failed: ['Takumi', 'Enzo'] })
  expect(outcome.error).toBeInstanceOf(UnreachableError)
  expect(posted).toEqual([])
})
