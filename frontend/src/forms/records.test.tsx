// @vitest-environment jsdom
// Changing a saved record. Adding one is tested in e2e/add.spec.ts.
import { act, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { lastClinic } from '../storage'
import { render } from '../testing'
import type { CareEvent, CareItem, DocumentInfo, Visit, Weight } from '../types'
import { EventForm } from './EventForm'
import { VisitForm } from './VisitForm'
import { WeightForm } from './WeightForm'

const item: CareItem = {
  id: 3,
  pet_id: 1,
  kind: 'med',
  name: 'Chew',
  initial_next_due: null,
  next_due: '2027-02-28',
  repeat_every: 1,
  repeat_unit: 'month',
  is_rabies: false,
  active: true,
  status: 'current',
  latest_events: [],
}
const document7: DocumentInfo = {
  id: 7,
  pet_id: 1,
  original_name: 'rabies.pdf',
  mime_type: 'application/pdf',
  size: 10,
  sha256: '',
  pages: 1,
  images: 1,
  kept: false,
  uses: 1,
  created_at: '2027-01-31T12:00:00Z',
}
const event: CareEvent = {
  id: 9,
  care_item_id: 3,
  given_on: '2027-01-31',
  next_due_as_printed: '2027-03-03',
  product: 'Brand',
  lot_number: 'L-1',
  tag_number: 'T-1',
  duration_label: '1 month',
  clinic: 'Elm Street',
  notes: 'With food',
  document_id: 7,
  document: document7,
  created_by: 'a@example.com',
  created_at: '2027-01-31T12:00:00Z',
}
const visit: Visit = {
  id: 4,
  pet_id: 1,
  visited_on: '2027-01-02',
  clinic: 'Elm Street',
  reason: 'Checkup',
  notes: null,
  document_id: 8,
  document: { ...document7, id: 8 },
}
const weight: Weight = { id: 5, pet_id: 1, weighed_on: '2027-01-02', weight_lb: 18.4 }

let requests: { method: string; url: string; body: unknown }[]
let respond: () => Response
/** What the server has now, which is read right before it is changed. */
const savedAs = (url: string) => [event, visit, weight].find(({ id }) => url.endsWith(`/${id}`))
let unmount: () => Promise<void>

beforeEach(() => {
  localStorage.clear()
  requests = []
  respond = () => Response.json({ id: 1 })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    // What the attached file looks like is no business of these tests.
    if (url.startsWith('/api/documents')) return new Promise(() => {})
    requests.push({
      method: init?.method ?? 'GET',
      url,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    })
    return (init?.method ?? 'GET') === 'GET' ? Response.json(savedAs(url)) : respond()
  })
})

afterEach(async () => {
  await unmount()
  vi.unstubAllGlobals()
})

async function show(form: ReactNode) {
  unmount = await render(form)
}

function control(label: string) {
  const found = [...document.querySelectorAll('label')].find((each) => each.textContent === label)
  if (!found) throw new Error(`No field ${label}`)
  return document.getElementById(found.htmlFor) as HTMLInputElement
}

async function type(label: string, value: string) {
  const input = control(label)
  const prototype = Object.getPrototypeOf(input) as object
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const save = () =>
  act(async () => {
    document.querySelector('form')!.requestSubmit()
  })

test('changing a dose replaces the whole record, and keeps what the form does not show', async () => {
  const onSaved = vi.fn()
  await show(<EventForm item={item} event={event} today="2027-02-01" onSaved={onSaved} />)
  expect(control('Given').value).toBe('2027-01-31')
  expect(control('Next due').value).toBe('2027-03-03')
  expect(document.querySelector('details')!.open).toBe(true)
  // Neither a suggestion nor the day's records are asked for.
  expect(requests).toEqual([])

  await type('Given', '2027-01-30')
  await type('Notes', '')
  expect(control('Next due').value).toBe('2027-03-03')
  await save()

  expect(requests).toEqual([
    { method: 'GET', url: '/api/care-events/9', body: undefined },
    {
      method: 'PUT',
      url: '/api/care-events/9',
      body: {
        given_on: '2027-01-30',
        next_due_as_printed: '2027-03-03',
        product: 'Brand',
        lot_number: 'L-1',
        tag_number: 'T-1',
        duration_label: '1 month',
        clinic: 'Elm Street',
        notes: '',
        document_id: 7,
      },
    },
  ])
  expect(onSaved).toHaveBeenCalledWith({ id: 1 }, false)
  expect(lastClinic.get()).toBeNull()
})

test('a tag number on a shot that is no longer the rabies shot can still be changed', async () => {
  const shot: CareItem = { ...item, kind: 'shot', repeat_every: null, repeat_unit: null }
  await show(<EventForm item={shot} event={event} today="2027-02-01" onSaved={() => {}} />)
  await type('Tag number', 'T-2')
  await save()
  expect(requests[1].body).toMatchObject({ tag_number: 'T-2' })
})

test('removing the next due date of a repeating med asks first', async () => {
  await show(<EventForm item={item} event={event} today="2027-02-01" onSaved={() => {}} />)
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  await type('Next due', '')
  await save()
  expect(requests).toEqual([])
  expect(document.querySelector('dialog')!.textContent).toContain('Save without a next due date?')
})

test('a dose that had no next due date can be changed without being asked', async () => {
  const undated = { ...event, next_due_as_printed: null }
  await show(<EventForm item={item} event={undated} today="2027-02-01" onSaved={() => {}} />)
  await type('Notes', 'Late')
  await save()
  expect(requests).toMatchObject([{ method: 'GET' }, { method: 'PUT', body: { next_due_as_printed: null, notes: 'Late' } }])
})

test('changing a visit replaces the whole record', async () => {
  const onSaved = vi.fn()
  await show(<VisitForm petId={1} visit={visit} today="2027-02-01" onSaved={onSaved} />)
  await type('Reason', 'Limping')
  await save()
  expect(requests).toEqual([
    { method: 'GET', url: '/api/visits/4', body: undefined },
    {
      method: 'PUT',
      url: '/api/visits/4',
      body: {
        visited_on: '2027-01-02',
        clinic: 'Elm Street',
        reason: 'Limping',
        notes: '',
        document_id: 8,
      },
    },
  ])
  expect(onSaved).toHaveBeenCalledOnce()
})

test('changing a weight replaces the whole record', async () => {
  await show(<WeightForm petId={1} weight={weight} today="2027-02-01" onSaved={() => {}} />)
  expect(control('Weight in pounds').value).toBe('18.4')
  await type('Weight in pounds', '18.6')
  await save()
  expect(requests).toEqual([
    { method: 'GET', url: '/api/weights/5', body: undefined },
    { method: 'PUT', url: '/api/weights/5', body: { weighed_on: '2027-01-02', weight_lb: 18.6 } },
  ])
})

test('a change with no clear answer does not say it failed', async () => {
  const onSaved = vi.fn()
  respond = () => new Response('', { status: 502 })
  await show(<WeightForm petId={1} weight={weight} today="2027-02-01" onSaved={onSaved} />)
  await type('Weight in pounds', '18.6')
  await save()
  expect(document.querySelector('[data-problem]')!.textContent).toBe(
    "Couldn't confirm it saved. Save again to make sure.",
  )
  expect(control('Weight in pounds').value).toBe('18.6')
  expect(onSaved).not.toHaveBeenCalled()

  respond = () => Response.json(weight)
  await save()
  expect(onSaved).toHaveBeenCalledOnce()
})
