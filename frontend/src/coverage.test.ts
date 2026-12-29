import { expect, it } from 'vitest'

import { coverage } from './coverage'
import type { CareEvent } from './types'

const TODAY = '2030-06-15'

const vaccine = (given: string | null, due: string | null) => ({
  next_due: due,
  latest_events: given ? [{ given_on: given } as CareEvent] : [],
})

it('runs from the day given to the due date, on one scale', () => {
  const { bars, today } = coverage(
    [vaccine('2029-06-15', '2030-06-01'), vaccine('2030-01-01', '2032-06-15')],
    TODAY,
  )
  const [late, current] = bars
  if (late.shape !== 'bar' || current.shape !== 'bar') throw new Error('Both have both dates')
  expect([late.isLate, current.isLate]).toEqual([true, false])
  // The oldest dose and the last date are a little inside the ends.
  expect(late.from).toBeGreaterThan(0)
  expect(late.from).toBeLessThan(3)
  expect(current.to).toBeGreaterThan(97)
  expect(current.to).toBeLessThan(100)
  // In the order of their dates.
  expect(late.from).toBeLessThan(current.from)
  expect(current.from).toBeLessThan(late.to)
  expect(late.to).toBeLessThan(today)
  expect(today).toBeLessThan(current.to)
})

it('never shows a date that is not on record', () => {
  const { bars, today } = coverage(
    [vaccine('2030-01-01', null), vaccine(null, '2030-12-01'), vaccine(null, null)],
    TODAY,
  )
  expect(bars.map(({ shape }) => shape)).toEqual(['given', 'due', 'none'])
  const [given, due] = bars.map((bar) => ('at' in bar ? bar.at : NaN))
  expect(given).toBeLessThan(today)
  expect(due).toBeGreaterThan(today)
})

it('is not late on the due date itself', () => {
  const [bar] = coverage([vaccine('2030-01-01', TODAY)], TODAY).bars
  expect(bar).toMatchObject({ shape: 'bar', isLate: false })
})

it('holds today, also with every date on one side of it, or none', () => {
  for (const items of [[vaccine('2020-01-01', '2021-01-01')], [vaccine(null, '2033-01-01')], [vaccine(null, null)], []]) {
    const { today } = coverage(items, TODAY)
    expect(today).toBeGreaterThan(0)
    expect(today).toBeLessThan(100)
  }
})

it('names the months at the ends, but not beside today', () => {
  const ends = (given: string, due: string) => {
    const { first, last } = coverage([vaccine(given, due)], TODAY)
    return [first, last]
  }
  expect(ends('2029-06-15', '2031-06-15')).toEqual(['May 2029', 'Jun 2031'])
  expect(ends('2030-06-01', '2032-06-20')).toEqual([null, 'Jul 2032'])
  expect(ends('2028-06-20', '2030-07-01')).toEqual(['Jun 2028', null])
})
