import { expect, it } from 'vitest'

import { historyByDay } from './history'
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
