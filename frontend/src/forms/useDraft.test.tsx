// @vitest-environment jsdom
import { act } from 'react'
import { useNavigate } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { MessageRegion } from '../components/Message'
import { draft, lastTyped, returnTo, unfinished } from '../storage'
import { render } from '../testing'
import {
  continueUnfinished,
  findUnfinished,
  leaveToSignIn,
  resume,
  useDraft,
  useForgetDrafts,
} from './useDraft'

let current: ReturnType<typeof useDraft<{ name: string; notes: string }>>
let navigate: ReturnType<typeof useNavigate>
let unmount = async () => {}

function Shell({ form = true }: { form?: boolean }) {
  navigate = useNavigate()
  useForgetDrafts()
  return (
    <>
      <MessageRegion />
      {form && <Form />}
    </>
  )
}

function Form() {
  current = useDraft('visit', { name: '', notes: '' })
  return null
}

/** What a page load does. */
async function start(path: string) {
  await unmount()
  window.history.replaceState(null, '', path)
  resume()
  unmount = await render(<Shell />)
}

const type = (name: string) => act(async () => current[1]({ ...current[0], name }))
const shown = () => document.querySelector('[role=status]')!.textContent

beforeEach(() => localStorage.clear())
afterEach(async () => {
  await unmount()
  unmount = async () => {}
  vi.useRealTimers()
})

const HOUR = 60 * 60 * 1000
/** Only the clock, so that everything else still runs. */
function later(hours: number) {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + hours * HOUR })
}

test('typing is stored as it changes, and restored after signing in', async () => {
  await start('/add?type=visit')
  expect(shown()).toBe('')
  await type('Checkup')
  expect(draft.get('visit')).toEqual({ name: 'Checkup', notes: '' })
  leaveToSignIn()
  expect(returnTo.get()).toBe('/add?type=visit')

  await start('/')

  expect(window.location.pathname + window.location.search).toBe('/add?type=visit')
  expect(returnTo.get()).toBeNull()
  expect(current[0]).toEqual({ name: 'Checkup', notes: '' })
  expect(shown()).toBe('We kept what you typed')
})

test('a form with nothing typed says nothing after signing in', async () => {
  await start('/add')
  leaveToSignIn()
  await start('/')
  expect(shown()).toBe('')
})

test('loading the same page again keeps what was typed and tried', async () => {
  await start('/add?type=visit')
  await type('Checkup')
  current[2].setTries(['/visits'])
  await start('/add?type=visit')
  expect(current[0].name).toBe('Checkup')
  expect(current[2].tries()).toEqual(['/visits'])
  expect(shown()).toBe('We kept what you typed')
})

test('loading it again works after its address was replaced', async () => {
  await start('/add')
  await type('Checkup')
  await act(async () => void navigate('/add?type=visit', { replace: true }))
  await start('/add?type=visit')
  expect(current[0].name).toBe('Checkup')
})

test.each(['/', '/add?type=shot'])('starting at %s instead starts fresh', async (other) => {
  await start('/add')
  await type('Checkup')
  await start(other)
  expect(current[0].name).toBe('')
  expect(draft.get('visit')).toBeNull()
  await start('/add')
  expect(current[0].name).toBe('')
})

test('what a restart left behind can be continued, with its tries', async () => {
  await start('/add?type=visit')
  await type('Checkup')
  current[2].setTries(['/visits'])
  await start('/')
  // Neither starting again nor typing something else loses it.
  await start('/')
  await type('Other')
  await act(async () => void navigate('/dogs'))
  const found = findUnfinished()!
  expect(found.address).toBe('/add?type=visit')

  continueUnfinished(found)
  await act(async () => void navigate(found.address))
  await unmount()
  unmount = await render(<Shell />)
  expect(current[0].name).toBe('Checkup')
  expect(current[2].tries()).toEqual(['/visits'])
  expect(shown()).toBe('We kept what you typed')
  expect(findUnfinished()).toBeNull()
  // From here on it is like any other typing.
  await act(async () => void navigate('/dogs'))
  await unmount()
  unmount = await render(<Shell />)
  expect(current[0].name).toBe('')
})

test('nothing is offered after a day, for nothing typed or for another site', async () => {
  await start('/add')
  await start('/')
  expect(findUnfinished()).toBeNull()
  await start('/add')
  await type('Checkup')
  await start('/')
  expect(findUnfinished()).not.toBeNull()
  unfinished.set({ ...findUnfinished()!, address: '//example.com/add' })
  expect(findUnfinished()).toBeNull()

  await start('/add')
  await type('Checkup')
  await start('/')
  later(25)
  expect(findUnfinished()).toBeNull()
})

test('typing is kept for a day', async () => {
  await start('/add')
  await type('Checkup')
  later(23)
  await start('/add')
  expect(current[0].name).toBe('Checkup')
  later(2)
  await start('/add')
  expect(current[0].name).toBe('')
  expect(draft.get('visit')).toBeNull()
})

test('a sign-in left for more than a day is not gone back to', async () => {
  await start('/add')
  await type('Checkup')
  leaveToSignIn()
  later(25)
  await start('/')
  expect(window.location.pathname).toBe('/')
  expect(returnTo.get()).toBeNull()
  expect(current[0].name).toBe('')
})

test('cleared typing does not come back', async () => {
  await start('/add')
  await type('Checkup')
  act(() => current[2].clear())
  leaveToSignIn()
  await start('/')
  expect(current[0].name).toBe('')
})

test('clearing late leaves what a newer form has typed', async () => {
  await start('/add')
  await type('Old')
  const late = current[2].clear
  await act(async () => void navigate('/dogs'))
  await unmount()
  await act(async () => void navigate('/add'))
  unmount = await render(<Shell />)
  await type('New')

  late()

  expect(draft.get('visit')).toEqual({ name: 'New', notes: '' })
  // A form shown again takes over what it shows, and can clear it.
  await unmount()
  unmount = await render(<Shell />)
  expect(current[0].name).toBe('New')
  current[2].clear()
  expect(draft.get('visit')).toBeNull()
})

test('what was tried goes wherever the typing does', async () => {
  await start('/add')
  await type('Checkup')
  current[2].setTries(['/visits'])
  // Shown again, as after another tab.
  await unmount()
  unmount = await render(<Shell />)
  expect(current[2].tries()).toEqual(['/visits'])

  leaveToSignIn()
  await start('/')
  expect(current[2].tries()).toEqual(['/visits'])

  current[2].clear()
  leaveToSignIn()
  await start('/')
  expect(current[2].tries()).toEqual([])
})

test('a form that was left can still tell what it tried, but not a newer one', async () => {
  await start('/add')
  const late = current[2]
  await act(async () => void navigate('/dogs'))
  await unmount()
  await act(async () => void navigate('/add'))
  unmount = await render(<Shell />)

  late.setTries(['/visits'])

  expect(late.tries()).toEqual(['/visits'])
  await unmount()
  unmount = await render(<Shell />)
  expect(current[2].tries()).toEqual([])
})

test('a save clears its draft even after another form has shown it', async () => {
  await start('/add')
  await type('Old')
  const { clear } = current[2]
  await unmount()
  unmount = await render(<Shell />)

  clear()

  await unmount()
  unmount = await render(<Shell />)
  expect(current[0].name).toBe('')
})

test('opening the page again starts fresh, but replacing the address does not', async () => {
  await start('/add')
  await type('Checkup')
  await act(async () => void navigate('/add?type=shot', { replace: true }))
  await unmount()
  unmount = await render(<Shell />)
  expect(current[0].name).toBe('Checkup')

  await act(async () => void navigate('/add?type=shot'))
  await unmount()
  unmount = await render(<Shell />)
  expect(current[0].name).toBe('')
})

test('typing lasts while the page does, and no longer', async () => {
  await start('/add')
  await type('Checkup')
  await act(async () => void navigate('/add?type=shot', { replace: true }))
  expect(draft.get('visit')).not.toBeNull()

  await act(async () => void navigate('/dogs'))
  expect(draft.get('visit')).toBeNull()
  leaveToSignIn()
  await start('/')
  expect(current[0].name).toBe('')
})

test('fields added since the draft was stored start as usual', async () => {
  returnTo.set('/add')
  lastTyped.set('/add', Date.now())
  draft.set('visit', { name: 'Checkup' })
  await start('/')
  expect(current[0]).toEqual({ name: 'Checkup', notes: '' })
})

test.each(['https://example.com/', '//example.com/', '/\\example.com', '/x/..//example.com', 'add', 'javascript:alert(1)'])(
  '%s is not gone to',
  async (address) => {
    returnTo.set(address)
    lastTyped.set(address, Date.now())
    await start('/dogs')
    expect(window.location.href).toBe(`${window.location.origin}/dogs`)
    expect(returnTo.get()).toBeNull()
  },
)
