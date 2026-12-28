// @vitest-environment jsdom
import { act } from 'react'
import { type NavigateFunction, useNavigate } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { render } from '../testing'
import { MessageRegion, useMessage } from './Message'

let message: ReturnType<typeof useMessage>
let navigate: NavigateFunction
let unmount: () => Promise<void>

function Probe() {
  message = useMessage()
  navigate = useNavigate()
  return <MessageRegion />
}

const region = () => document.querySelector('[role=status]')!
const button = (name: string) =>
  [...document.querySelectorAll('button')].find(
    (each) => (each.getAttribute('aria-label') ?? each.textContent) === name,
  )!

beforeEach(async () => {
  window.history.replaceState(null, '', '/add')
  unmount = await render(<Probe />)
})

afterEach(() => unmount())

it('has a live region before there is anything to say', async () => {
  const before = region()
  expect(before.textContent).toBe('')

  await act(async () => message.show('Saved'))

  expect(region()).toBe(before)
  expect(before.textContent).toBe('Saved')
})

it('is replaced by the next message, and can be cleared', async () => {
  await act(async () => message.show('First'))
  await act(async () => message.show('Second'))
  expect(region().textContent).toBe('Second')

  await act(async () => message.clear())
  expect(region().textContent).toBe('')
})

it('goes away when dismissed', async () => {
  await act(async () => message.show('Saved'))
  await act(async () => button('Dismiss').click())

  expect(region().textContent).toBe('')
})

it('runs its action once and goes away', async () => {
  const run = vi.fn()
  await act(async () => message.show('Logged', { label: 'Undo', run }))
  const undo = button('Undo')

  // A double tap: each tap is handled on its own.
  await act(async () => undo.click())
  await act(async () => undo.click())

  expect(run).toHaveBeenCalledOnce()
  expect(region().textContent).toBe('')
})

it('keeps a message that its action shows', async () => {
  const run = () => message.show('Undone')
  await act(async () => message.show('Logged', { label: 'Undo', run }))
  await act(async () => button('Undo').click())

  expect(region().textContent).toBe('Undone')
})

it('goes away when the screen changes', async () => {
  await act(async () => message.show('Saved'))
  await act(async () => navigate('/dogs/1'))

  expect(region().textContent).toBe('')
})

it.each([
  [
    'before',
    () => {
      message.show('Saved')
      void navigate('/dogs/1')
    },
  ],
  [
    'after',
    () => {
      void navigate('/dogs/1')
      message.show('Saved')
    },
  ],
])('survives the navigation it was shown just %s, but not the next', async (_, save) => {
  await act(async () => save())
  expect(window.location.pathname).toBe('/dogs/1')
  expect(region().textContent).toBe('Saved')

  await act(async () => navigate('/'))
  expect(region().textContent).toBe('')
})

it('stays when only the search part of the address changes', async () => {
  await act(async () => message.show('Saved'))
  await act(async () => navigate('/add?type=med'))

  expect(region().textContent).toBe('Saved')
})
