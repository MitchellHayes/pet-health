import { describe, expect, it } from 'vitest'

import {
  eventsByYear,
  historyByDay,
  historyByItem,
  historyByYear,
  recentDays,
  totalText,
} from './history'
import type { CareEvent, CareItem, Visit } from './types'

const items = [
  { id: 1, name: 'Rabies', kind: 'shot' },
  { id: 2, name: 'DHPP', kind: 'shot' },
  { id: 3, name: 'Chew', kind: 'med' },
] as CareItem[]

let id = 0
const event = (care_item_id: number, change: Partial<CareEvent> = {}) =>
  ({
    id: ++id,
    care_item_id,
    given_on: '2030-03-01',
    clinic: null,
    document_id: null,
    created_by: 'sam@example.com',
    ...change,
  }) as CareEvent
const visit = (change: Partial<Visit> = {}) =>
  ({ id: ++id, visited_on: '2030-03-01', clinic: null, reason: null, document_id: null, ...change }) as Visit

const elm = { clinic: 'Elm Street' }

/** The one day there is, in short. */
function only(events: CareEvent[], visits: Visit[] = []) {
  const days = historyByDay(items, events, visits)
  expect(days).toHaveLength(1)
  const { records, note, file } = days[0]
  return { records: records.map(({ title, detail }) => [title, detail]), note, file }
}

it('says the clinic and who added it once, if they are the same', () => {
  expect(only([event(1, elm), event(2, elm)])).toEqual({
    records: [['Rabies', ''], ['DHPP', '']],
    note: 'Elm Street. Added by sam',
    file: null,
  })
})

it.each([
  ['another clinic', { clinic: 'Oak Street' }, 'Oak Street'],
  ['no clinic', { clinic: null }, ''],
])('says the clinic on each with %s', (_, change, detail) => {
  expect(only([event(1, elm), event(2, change)])).toMatchObject({
    records: [['Rabies', 'Elm Street'], ['DHPP', detail]],
    note: 'Added by sam',
  })
})

it('says who added it on each if they differ, also with the same name at another address', () => {
  expect(only([event(1, elm), event(2, { ...elm, created_by: 'kim@example.com' })])).toMatchObject({
    records: [['Rabies', 'Added by sam'], ['DHPP', 'Added by kim']],
    note: 'Elm Street',
  })
  expect(only([event(1), event(2, { created_by: 'sam@example.org' })]).note).toBe('')
})

it('says both on each if both differ', () => {
  const other = { clinic: 'Oak Street', created_by: 'kim@example.com' }
  expect(only([event(1, elm), event(2, other)]).records).toEqual([
    ['Rabies', 'Elm Street, added by sam'],
    ['DHPP', 'Oak Street, added by kim'],
  ])
})

it.each([
  ['one vaccine', [1], 'Vaccine added by sam'],
  ['vaccines', [1, 2], 'Vaccines added by sam'],
  ['one med', [3], 'Med added by sam'],
  ['both', [1, 3], 'Vaccines and meds added by sam'],
  ['one that is not in the list', [9], 'Record added by sam'],
])('credits no one with a visit beside %s', (_, ids, note) => {
  const { records, note: said } = only(ids.map((each) => event(each)), [visit({ reason: 'Checkup' })])
  expect(records[0]).toEqual(['Checkup', ''])
  expect(said).toBe(note)
})

it('says nothing about who added a visit on its own', () => {
  expect(only([], [visit(elm)])).toEqual({ records: [['Visit', '']], note: 'Elm Street', file: null })
})

it('has one file for the day only if every record has it', () => {
  const file = { document_id: 7 }
  expect(only([event(1, file), event(2, file)], [visit(file)]).file).toBe(7)
  expect(only([event(1, file), event(2)]).file).toBeNull()
  expect(only([event(1, file), event(2, { document_id: 8 })]).file).toBeNull()
})

it('is newest first, and keeps two events of one item on one day', () => {
  const days = historyByDay(
    items,
    [event(1, { given_on: '2029-01-01' }), event(1), event(1)],
    [visit({ visited_on: '2030-02-01' })],
  )
  expect(days.map(({ day, records }) => [day, records.length])).toEqual([
    ['2030-03-01', 2],
    ['2030-02-01', 1],
    ['2029-01-01', 1],
  ])
  expect(new Set(days[0].records.map(({ to }) => to)).size).toBe(2)
})

/** A monthly med beside the others, which don't repeat. */
const monthly = { id: 4, name: 'Heartworm', kind: 'med', repeat_every: 1, repeat_unit: 'month' }
const more = [...items.map((item) => ({ ...item, repeat_every: null })), monthly] as CareItem[]
const month = (year: number, each: number) => `${year}-${String(each).padStart(2, '0')}-01`

it('leaves doses of a repeating med out of the latest days, and nothing else', () => {
  const events = [
    event(4, { given_on: '2030-06-01' }),
    event(4, { given_on: '2030-05-01' }),
    event(3, { given_on: '2030-04-02' }),
    event(1, { given_on: '2030-03-01' }),
    // Given on the day of a visit, which stays.
    event(4, { given_on: '2030-02-01' }),
    // Not in the list yet, so nothing says that it repeats.
    event(9, { given_on: '2030-01-01' }),
  ]
  const visits = [visit({ visited_on: '2030-02-01', reason: 'Checkup' })]
  const said = (most: number) =>
    recentDays(more, events, visits, most).map(({ records }) => records.map(({ title }) => title))
  expect(said(3)).toEqual([['Chew'], ['Rabies'], ['Checkup']])
  expect(said(9)).toHaveLength(4)
})

describe('historyByYear', () => {
  it('joins three doses of a repeating med in a year, at the place of the last one', () => {
    const doses = [3, 2, 1].map((each) => event(4, { given_on: month(2030, each) }))
    const events = [event(1, { given_on: '2030-02-14' }), ...doses, event(4, { given_on: month(2029, 12) })]
    const visits = [visit({ visited_on: '2030-03-01', reason: 'Checkup' })]
    const [newest, oldest] = historyByYear(more, events, visits)
    expect(newest.summary).toBe('1 visit, 1 vaccine, 3 doses')
    expect(newest.rows.map((row) => (row.doses ? row.doses.length : row.day.records.map(({ title }) => title)))).toEqual([
      ['Checkup'],
      3,
      ['Rabies'],
    ])
    // Too few to join.
    expect(oldest).toMatchObject({ year: '2029', summary: '1 dose', rows: [{ day: { day: '2029-12-01' } }] })
  })

  it('never joins doses of a med that does not repeat', () => {
    const events = [1, 2, 3, 4].map((each) => event(3, { given_on: month(2030, each) }))
    expect(historyByYear(more, events, [])[0].rows).toHaveLength(4)
  })

  it('counts a record whose item is not in the list yet', () => {
    expect(historyByYear(more, [event(9), event(9)], [])[0].summary).toBe('2 records')
  })
})

it('has every record of ten years exactly once, whichever way it is sorted', () => {
  const years = Array.from({ length: 10 }, (_, index) => 2021 + index)
  const events = years.flatMap((year) => [
    ...Array.from({ length: 12 }, (_, index) => event(4, { given_on: month(year, index + 1) })),
    ...[1, 2, 1, 2].map((item, index) => event(item, { given_on: `${year}-10-1${index % 3}` })),
  ])
  const visits = years.map((year) => visit({ visited_on: `${year}-10-10` }))
  const all = [...events.map(({ id }) => `/events/${id}`), ...visits.map(({ id }) => `/visits/${id}`)].sort()
  expect(all).toHaveLength(170)
  expect(totalText(events, visits)).toBe('170 records since 2021')

  const byYear = historyByYear(more, events, visits)
  expect(
    byYear
      .flatMap(({ rows }) => rows)
      .flatMap((row) => row.doses ? row.doses.map(({ id }) => `/events/${id}`) : row.day.records.map(({ to }) => to),
      )
      .sort(),
  ).toEqual(all)
  const numbers = byYear.flatMap(({ summary }) => summary.match(/\d+/g)!.map(Number))
  expect(numbers.reduce((sum, each) => sum + each)).toBe(170)

  const byItem = (['shot', 'med'] as const).flatMap((kind) => historyByItem(more, events, kind))
  expect(byItem.flatMap((each) => each.events.map(({ id }) => id)).sort()).toEqual(events.map(({ id }) => id).sort())
  const doses = byItem.find(({ item }) => item.id === 4)!.events
  expect(eventsByYear(doses).map((each) => [each.year, each.events.length])).toEqual(
    years.map((year) => [String(year), 12]).reverse(),
  )
})

it('sorts vaccines with rabies first and meds with those that repeat first, then by name', () => {
  const list = [
    ...more.map((item) => (item.id === 1 ? { ...item, is_rabies: true } : item)),
    { id: 5, name: 'Bordetella', kind: 'shot', repeat_every: null },
    { id: 6, name: 'Never given', kind: 'shot', repeat_every: null },
  ] as CareItem[]
  const events = [1, 2, 3, 4, 5].map((each) => event(each))
  const names = (kind: 'shot' | 'med') => historyByItem(list, events, kind).map(({ item }) => item.name)
  expect(names('shot')).toEqual(['Rabies', 'Bordetella', 'DHPP'])
  expect(names('med')).toEqual(['Heartworm', 'Chew'])
})

it('says how many records there are, and since when', () => {
  expect(totalText([], [])).toBe('')
  expect(totalText([event(1)], [visit({ visited_on: '2029-05-01' })])).toBe('2 records since 2029')
})
