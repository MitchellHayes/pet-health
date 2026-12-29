import { describe, expect, it } from 'vitest'

import { COLORS, ownFace, suggestColor } from './pets'
import type { Species } from './types'

it.each<[string, Species, string | null]>([
  ['Takumi', 'dog', 'takumi'],
  ['  ENZO ', 'dog', 'enzo'],
  ['mozzie', 'cat', 'mozzie'],
  ['Aston', 'cat', 'aston'],
  // The wrong species, and typed past.
  ['Aston', 'dog', null],
  ['Takumi', 'cat', null],
  ['Astonish', 'cat', null],
  ['Takumi 2', 'dog', null],
  ['', 'dog', null],
  ['constructor', 'dog', null],
])('%s the %s has the face %s', (name, species, face) => {
  expect(ownFace({ name, species })).toBe(face)
})

describe('suggestColor', () => {
  const rex = { name: 'Rex', species: 'dog' } as const
  const others = (...colors: string[]) => colors.map((color) => ({ color }))

  it('goes with a face of its own, whoever has that color', () => {
    expect(suggestColor({ name: 'mozzie', species: 'cat' }, others('blue'))).toBe('blue')
    expect(suggestColor({ name: 'mozzie', species: 'dog' }, [])).toBe('orange')
  })

  it('is the first that no other pet has', () => {
    expect(suggestColor(rex, [])).toBe('orange')
    expect(suggestColor(rex, others('tan', 'orange'))).toBe('gold')
  })

  it('is one of those with the fewest pets once all are taken', () => {
    const all = COLORS.map(([color]) => color)
    expect(suggestColor(rex, others(...all))).toBe('orange')
    expect(suggestColor(rex, others(...all, 'orange', 'tan'))).toBe('gold')
  })
})
