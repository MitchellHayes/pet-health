import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { draft, lastClinic, returnTo } from './storage'
import { theme } from './theme'

function memory() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

let html: { dataset: Record<string, string> }

beforeEach(() => {
  html = { dataset: {} }
  vi.stubGlobal('document', { documentElement: html })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('storage that works', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memory())
  })

  it.each([
    ['lastClinic', lastClinic, 'Elm Street Vets'],
    ['returnTo', returnTo, '/add?type=shot'],
  ])('%s is kept until cleared', (_, slot, value) => {
    expect(slot.get()).toBeNull()

    slot.set(value)
    expect(slot.get()).toBe(value)

    slot.clear()
    expect(slot.get()).toBeNull()
  })

  it('keeps each draft apart', () => {
    draft.set('shot', { clinic: 'Elm Street Vets' })
    draft.set('visit', { reason: 'Checkup' })

    draft.clear('shot')

    expect(draft.get('shot')).toBeNull()
    expect(draft.get('visit')).toEqual({ reason: 'Checkup' })
  })

  it('ignores a draft it cannot read', () => {
    draft.set('shot', {})
    vi.stubGlobal('localStorage', { ...memory(), getItem: () => '{"clinic":' })

    expect(draft.get('shot')).toBeNull()
  })

  it('keeps and applies the theme', () => {
    expect(theme.get()).toBe('auto')

    theme.set('dark')

    expect(theme.get()).toBe('dark')
    expect(html.dataset.theme).toBe('dark')
  })

  it('takes an unknown theme as auto', () => {
    vi.stubGlobal('localStorage', { ...memory(), getItem: () => 'purple' })

    expect(theme.get()).toBe('auto')
  })
})

const refuse = () => {
  throw new DOMException('The quota has been exceeded', 'QuotaExceededError')
}

describe.each([
  [
    'methods throw',
    () => vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse }),
  ],
  ['object is missing', () => vi.stubGlobal('localStorage', undefined)],
])('storage whose %s', (_, breakIt) => {
  beforeEach(breakIt)

  it('never breaks the app', () => {
    lastClinic.set('Elm Street Vets')
    lastClinic.clear()
    returnTo.set('/add')
    returnTo.clear()
    draft.set('shot', { clinic: 'Elm Street Vets' })
    draft.clear('shot')

    expect(lastClinic.get()).toBeNull()
    expect(returnTo.get()).toBeNull()
    expect(draft.get('shot')).toBeNull()
  })

  it('still changes the theme for now', () => {
    theme.set('dark')

    expect(html.dataset.theme).toBe('dark')
    expect(theme.get()).toBe('dark')
  })
})
