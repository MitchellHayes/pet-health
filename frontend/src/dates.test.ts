import { afterEach, describe, expect, it, vi } from 'vitest'

import { age, daysBetween, fullDay, longDay, shortDay } from './dates'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe.each([
  ['Pacific/Auckland', -780],
  ['UTC', 0],
  ['America/Los_Angeles', 480],
])('on a phone set to %s', (zone, offset) => {
  it('shows the day as written', () => {
    vi.stubEnv('TZ', zone)
    // Without this, a zone that wasn't applied would go unnoticed.
    expect(new Date(2027, 0, 1).getTimezoneOffset()).toBe(offset)

    expect(shortDay('2027-01-01')).toBe('Jan 1')
    expect(longDay('2027-01-01')).toBe('Jan 1, 2027')
    expect(fullDay('2027-01-01')).toBe('Friday, January 1')
  })

  it('counts days across a clock change', () => {
    vi.stubEnv('TZ', zone)
    expect(daysBetween('2027-03-01', '2027-04-30')).toBe(60)
    expect(daysBetween('2027-04-30', '2027-03-01')).toBe(-60)
  })
})

describe('age', () => {
  it.each([
    ['2027-01-01', 'Under a month old'],
    ['2026-12-16', 'Under a month old'],
    ['2026-12-15', '1 month old'],
    ['2026-06-15', '7 months old'],
    ['2026-01-16', '11 months old'],
    ['2026-01-15', '1 year old'],
    ['2025-07-16', '1 year old'],
    ['2025-07-15', '1.5 years old'],
    ['2025-01-16', '1.5 years old'],
    ['2025-01-15', '2 years old'],
  ])('for a dog born on %s is %s', (born, words) => {
    expect(age(born, false, '2027-01-15')).toBe(words)
  })

  it('says when it is an estimate', () => {
    expect(age('2025-07-15', true, '2027-01-15')).toBe('About 1.5 years old')
  })

  it('is empty with no birth date', () => {
    expect(age(null, false, '2027-01-15')).toBe('')
  })
})
