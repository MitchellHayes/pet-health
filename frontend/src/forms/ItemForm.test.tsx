// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, expect, test, vi } from 'vitest'

import { render } from '../testing'
import { ItemForm } from './ItemForm'

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

const labels = () => [...document.querySelectorAll('label')].map((label) => label.textContent)

test('the short form for a shot asks for its name and whether it is rabies', async () => {
  await render(<ItemForm dogId={1} kind="shot" short onSaved={() => {}} />)
  expect(labels()).toEqual(['Name', 'This is the rabies vaccine'])
})

test('the short form for a med asks for its name and repeat', async () => {
  await render(<ItemForm dogId={1} kind="med" short onSaved={() => {}} />)
  expect(labels()).toEqual(['Name', 'Repeats every', 'Unit'])
})

test.each([
  ['shot', ['Name', 'This is the rabies vaccine', 'Last given', 'Next due']],
  ['med', ['Name', 'Repeats every', 'Unit', 'Last given', 'Next due']],
] as const)('the full form for a new %s also asks when it was last given', async (kind, expected) => {
  await render(<ItemForm dogId={1} kind={kind} onSaved={() => {}} />)
  expect(labels()).toEqual(expected)
})

// The Add screen puts it inside its own form, so it must not be a form itself.
test('the short form saves on Enter without being a form', async () => {
  const fetch = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'POST' ? Response.json({ id: 7 }, { status: 201 }) : Response.json([]),
  )
  vi.stubGlobal('fetch', fetch)
  const onSaved = vi.fn()
  await render(<ItemForm dogId={1} kind="shot" short onSaved={onSaved} />)
  expect(document.querySelector('form')).toBeNull()

  const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
  await act(async () => {
    document.querySelector('input')!.dispatchEvent(enter)
  })

  expect(enter.defaultPrevented).toBe(true)
  expect(fetch).toHaveBeenCalledWith('/api/care-items', expect.objectContaining({ method: 'POST' }))
  const [, init] = fetch.mock.calls.at(-1)!
  expect(JSON.parse(init!.body as string)).toEqual({
    dog_id: 1,
    kind: 'shot',
    name: '',
    initial_next_due: null,
    repeat_every: null,
    repeat_unit: null,
    is_rabies: false,
    active: true,
  })
  expect(onSaved).toHaveBeenCalledWith({ id: 7 })
})
