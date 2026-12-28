// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'

import { withEdit } from './edits'

const saved = { name: 'Chew', every: '3', unit: 'month' }
const pairs: (keyof typeof saved)[][] = [['every', 'unit']]
type Edits = Partial<typeof saved>
const edit = (edits: Edits, part: Edits, now = saved) => withEdit(edits, part, now, pairs)

describe('a field on its own', () => {
  test('is kept once it is changed, and dropped when taken back', () => {
    const edits = edit({}, { name: 'Pill' })
    expect(edits).toEqual({ name: 'Pill' })
    expect(edit(edits, { name: 'Chew' })).toEqual({})
  })
})

describe('a pair', () => {
  test.each([
    ['one half', { every: '2' }, { every: '2', unit: 'month' }],
    ['the other half', { unit: 'week' }, { every: '3', unit: 'week' }],
  ])('is kept whole when %s changes', (_, part, expected) => {
    expect(edit({}, part)).toEqual(expected)
  })

  test('is unchanged once both halves are back', () => {
    let edits = edit({}, { every: '2' })
    edits = edit(edits, { unit: 'week' })
    edits = edit(edits, { every: '3' })
    expect(edits).toEqual({ every: '3', unit: 'week' })
    expect(edit(edits, { unit: 'month' })).toEqual({})
  })

  test('keeps the half that was shown when the saved pair changes later', () => {
    const now = { ...saved, every: '6', unit: 'week' }
    const edits = edit({}, { every: '2' })
    expect(edit(edits, { every: '4' }, now)).toEqual({ every: '4', unit: 'month' })
  })

  test('is left alone by a change to something else', () => {
    expect(edit({}, { name: 'Pill' })).toEqual({ name: 'Pill' })
    expect(edit({ every: '2', unit: 'month' }, { name: 'Pill' })).toEqual({
      name: 'Pill',
      every: '2',
      unit: 'month',
    })
  })
})
