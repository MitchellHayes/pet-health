import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { SessionExpiredError, UnreachableError } from './api'
import { markGiven } from './markGiven'
import type { CareEvent, Entry, Today } from './types'

const entry: Entry = {
  species: 'dog',
  kind: 'med',
  name: 'Chew',
  due: '2030-03-05',
  days: 4,
  items: [
    { id: 11, pet_id: 1, pet_name: 'Takumi', suggested_next_due: '2030-04-01', given_today: false, latest_event_id: null },
    { id: 12, pet_id: 2, pet_name: 'Enzo', suggested_next_due: '2030-04-01', given_today: false, latest_event_id: null },
  ],
}

/** What the server says when asked again. */
let fresh: Today
let posted: unknown[]
/** Items whose post fails, and how `/today` fails if it does. */
let refused: Map<number, () => Response>
let today: () => Response
/** The events the server holds, and how it answers when asked for them. */
let stored: Partial<CareEvent>[]
let lookup: (url: string) => Response

const ME = 'me@example.com'
const offline = () => {
  throw new TypeError('Failed to fetch')
}
const expired = () => new Response(null, { status: 401 })
const broken = () => new Response(null, { status: 502 })
const conflict = () => Response.json({ detail: 'Already' }, { status: 409 })
const rejected = () => Response.json({ detail: 'No' }, { status: 422 })

/** An event the server already has, for the second pet. */
function held(change: Partial<CareEvent> = {}): Partial<CareEvent> {
  return { id: 500, care_item_id: 12, given_on: '2030-03-01', created_by: ME, ...change }
}

function answer(change: Partial<Today> = {}): Today {
  return {
    today: '2030-03-01',
    headline: '',
    headline_late: null,
    headline_next: null,
    pets: [],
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
  stored = []
  lookup = (url) => {
    if (url === '/api/me') return Response.json({ email: ME })
    const id = Number(new URL(url, 'http://test').searchParams.get('care_item_id'))
    return Response.json(stored.filter((event) => event.care_item_id === id))
  }
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/today') return today()
    if (init?.method !== 'POST') return lookup(url)
    expect(url).toBe('/api/care-events')
    const body = JSON.parse(init.body as string)
    posted.push(body)
    const refusal = refused.get(body.care_item_id)
    if (refusal) return refusal()
    return Response.json({ id: 100 + body.care_item_id, ...body }, { status: 201 })
  })
})

afterEach(() => vi.unstubAllGlobals())

it('logs one event for each pet, dated by the server', async () => {
  const outcome = await markGiven(entry)

  expect(outcome.result).toBe('logged')
  expect(outcome.events.map((event) => event.id)).toEqual([111, 112])
  expect(outcome.failed).toEqual([])
  expect(posted).toEqual([
    { care_item_id: 11, given_on: '2030-03-01', next_due_as_printed: '2030-04-01', seen_ids: [] },
    { care_item_id: 12, given_on: '2030-03-01', next_due_as_printed: '2030-04-01', seen_ids: [] },
  ])
})

it('sends the next date exactly as the server now suggests it, not as the screen had it', async () => {
  const items = entry.items.map((item) => ({ ...item, suggested_next_due: '2030-04-17' }))
  fresh = answer({ today: '2030-03-02', upcoming: [{ ...entry, items }] })

  await markGiven(entry)

  expect(posted).toEqual([
    { care_item_id: 11, given_on: '2030-03-02', next_due_as_printed: '2030-04-17', seen_ids: [] },
    { care_item_id: 12, given_on: '2030-03-02', next_due_as_printed: '2030-04-17', seen_ids: [] },
  ])
})

it('finds the entry among the overdue ones too', async () => {
  fresh = answer({ upcoming: [], overdue: [entry] })

  expect((await markGiven(entry)).result).toBe('logged')
})

it.each<[string, Partial<Entry>]>([
  ['its due date moved', { due: '2030-04-05' }],
  ['one pet was logged', { items: [entry.items[1]] }],
  ['it was renamed', { name: 'Tablet' }],
  [
    'it no longer repeats',
    { items: entry.items.map((item) => ({ ...item, suggested_next_due: null })) },
  ],
  [
    'it was given today, though its due date has not moved',
    { items: entry.items.map((item) => ({ ...item, given_today: true })) },
  ],
  ['one pet was given it today', { items: [{ ...entry.items[0], given_today: true }, entry.items[1]] }],
])('logs nothing when %s', async (_, change) => {
  fresh = answer({ upcoming: [{ ...entry, ...change }] })

  const outcome = await markGiven(entry)

  expect(outcome).toEqual({ result: 'changed', events: [], failed: [], unconfirmed: [], already: [] })
  expect(posted).toEqual([])
})

it('keeps what was saved when the second pet fails', async () => {
  refused.set(12, offline)

  const outcome = await markGiven(entry)

  expect(outcome.result).toBe('partial')
  expect(outcome.events.map((event) => event.id)).toEqual([111])
  expect(outcome.failed).toEqual(['Enzo'])
  expect(outcome.error).toBeInstanceOf(UnreachableError)
})

it('still tries the second pet when the first fails', async () => {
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

it.each([
  ['the server is out of reach', offline, UnreachableError],
  ['the session has expired', expired, SessionExpiredError],
] as const)('posts nothing, and knows it, when %s from the start', async (_, how, error) => {
  today = how

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'unsent', events: [], unconfirmed: [] })
  expect(outcome.error).toBeInstanceOf(error)
  expect(posted).toEqual([])
})

it.each<[string, () => Response]>([
  ['lost its answer', offline],
  ['met a server error', broken],
])('counts a dose as saved when its post %s but the server has it', async (_, how) => {
  refused.set(12, how)
  stored = [held(), held({ id: 400, given_on: '2030-02-01' })]

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'logged', failed: [], unconfirmed: [] })
  expect(outcome.events.map((event) => event.id)).toEqual([111, 500])
})

it('says not saved when the server has no event today', async () => {
  refused.set(12, broken)
  stored = [held({ given_on: '2030-02-01' })]

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'partial', failed: ['Enzo'], unconfirmed: [] })
})

it.each<[string, Partial<CareEvent>[]]>([
  ['the other person added it', [held({ created_by: 'them@example.com' })]],
  ['there are two', [held(), held({ id: 501 })]],
])('cannot confirm a lost post when %s', async (_, events) => {
  refused.set(12, offline)
  stored = events

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'partial', failed: [], unconfirmed: ['Enzo'] })
  expect(outcome.events.map((event) => event.id)).toEqual([111])
})

it('cannot confirm a lost post when the server cannot be asked', async () => {
  refused.set(11, offline)
  refused.set(12, offline)
  lookup = offline

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'failed', events: [], unconfirmed: ['Takumi', 'Enzo'] })
})

it('takes the server at its word when it refuses a post', async () => {
  refused.set(12, rejected)
  stored = [held()]

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'partial', failed: ['Enzo'], unconfirmed: [] })
})

it('leaves an expired session to the notice, even one found while asking', async () => {
  refused.set(12, offline)
  lookup = expired

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ unconfirmed: ['Enzo'] })
  expect(outcome.error).toBeInstanceOf(SessionExpiredError)
})

it('says whose dose the other person logged in the same moment', async () => {
  refused.set(12, conflict)

  const outcome = await markGiven(entry)

  expect(outcome).toMatchObject({ result: 'partial', failed: [], unconfirmed: [], already: ['Enzo'] })
  expect(outcome.events.map((event) => event.id)).toEqual([111])
  expect(outcome.error).toBeUndefined()
})

it('counts as already updated when the other person logged every dose in the same moment', async () => {
  refused.set(11, conflict)
  refused.set(12, conflict)

  expect(await markGiven(entry)).toMatchObject({ result: 'changed', events: [], failed: [] })
})

it('logs only the pet that was asked for, if the entry is a part of what is shared', async () => {
  const [takumi, enzo] = entry.items
  const outcome = await markGiven({ ...entry, items: [enzo] }, true)
  expect(outcome).toMatchObject({ result: 'logged', failed: [] })
  expect(posted).toMatchObject([{ care_item_id: enzo.id }])

  // Without that, a pet more means that the screen is out of date.
  posted = []
  expect((await markGiven({ ...entry, items: [takumi] })).result).toBe('changed')
  expect(posted).toEqual([])
})

it.each([
  ['was given it today', { items: [entry.items[0], { ...entry.items[1], given_today: true }] }],
  ['is no longer in it', { items: [entry.items[0]] }],
  ['has another due date', { due: '2030-03-06' }],
])('logs nothing for one pet that %s', async (_, change) => {
  fresh = answer({ upcoming: [{ ...entry, ...change }] })
  const outcome = await markGiven({ ...entry, items: [entry.items[1]] }, true)
  expect(outcome.result).toBe('changed')
  expect(posted).toEqual([])
})
