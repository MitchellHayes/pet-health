import type { APIRequestContext } from '@playwright/test'

import { addDocument, addDog, addEvent, addItem, addVisit, addWeight, archive, pdf, reset, shift, today } from './helpers.ts'

/** The longest name the server takes, as one word. That is the hardest to fit. */
export const long = (start: string) => start.padEnd(100, 'abcdefghij')

/** As long, but with places to break it. */
export const wordy = (start: string) => start.padEnd(100, ' and some more').trimEnd().padEnd(100, 's')

export const CLINIC = long('Clinic')
/** File names can be longer still. */
export const FILE = `${'rabies-certificate'.padEnd(251, 'abcdefghij')}.pdf`

/**
 * Every kind of record, all with names of 100 characters. Two dogs have records. The third has
 * none, so what the first two share says both their names.
 */
export async function seedLong(request: APIRequestContext) {
  await reset(request)
  const day = await today(request)
  const birth_date = shift(day, -500)
  const dog = await addDog(request, { name: long('Takumi'), breed: long('Shiba'), birth_date })
  const second = await addDog(request, { name: wordy('Enzo'), breed: wordy('Mixed') })
  const empty = await addDog(request, { name: long('Momo'), breed: long('Poodle') })
  const names = { shot: long('Bordetella'), med: long('Heartworm') }

  const rabies = await addItem(request, { dog_id: dog.id, name: long('Rabies'), is_rabies: true })
  const event = await addEvent(request, {
    care_item_id: rabies.id,
    given_on: day,
    next_due_as_printed: shift(day, 1000),
    product: long('Product'),
    lot_number: long('Lot'),
    tag_number: long('Tag'),
    duration_label: long('Years'),
    clinic: CLINIC,
    notes: `${long('Notes')} ${wordy('Notes')}`,
  })
  // For the full history: more than are shown at first, and doses that are joined in one row.
  for (const years of [1, 2, 3]) {
    await addEvent(request, { care_item_id: rabies.id, given_on: shift(day, -365 * years), clinic: CLINIC })
  }
  const chew = { kind: 'med', repeat_every: 1, repeat_unit: 'month' } as const
  const { id: chewId } = await addItem(request, { ...chew, dog_id: dog.id, name: long('Chew') })
  for (const days of [-900, -901, -902]) {
    await addEvent(request, { care_item_id: chewId, given_on: shift(day, days), next_due_as_printed: shift(day, 40) })
  }
  const overdue = await addItem(request, {
    dog_id: dog.id,
    name: names.shot,
    initial_next_due: shift(day, -6),
  })
  await addItem(request, { dog_id: dog.id, name: wordy('DHPP') })
  await addItem(request, { dog_id: second.id, name: wordy('Lyme'), initial_next_due: shift(day, 14) })
  const old = await addItem(request, { dog_id: second.id, name: long('Old'), active: false })
  const archived = await addDog(request, { name: long('Rex'), breed: wordy('Poodle') })
  await archive(request, archived)
  const daily = { kind: 'med', repeat_every: 1, repeat_unit: 'day' } as const
  const drops = await addItem(request, { ...daily, dog_id: dog.id, name: long('Drops') })
  await addEvent(request, { care_item_id: drops.id, given_on: day, next_due_as_printed: shift(day, 1) })
  // What two dogs share: overdue, coming up, and with no repeat, so with a link for each dog.
  // The last has no next date either, so it may be finished.
  for (const dog_id of [dog.id, second.id]) {
    const med = { kind: 'med', dog_id } as const
    const monthly = { ...med, repeat_every: 1, repeat_unit: 'month' } as const
    await addItem(request, { ...monthly, name: long('Flea'), initial_next_due: shift(day, -1) })
    await addItem(request, { ...monthly, name: names.med, initial_next_due: shift(day, 4) })
    await addItem(request, { ...med, name: long('Ear'), initial_next_due: shift(day, 20) })
    const pills = await addItem(request, { ...med, name: long('Pills') })
    await addEvent(request, { care_item_id: pills.id, given_on: shift(day, -10) })
  }
  const file = await addDocument(request, dog.id, FILE, pdf(12))
  const visit = await addVisit(request, {
    dog_id: dog.id,
    visited_on: day,
    clinic: CLINIC,
    reason: long('Checkup'),
    notes: long('Notes'),
    document_id: file.id,
  })
  await addWeight(request, { dog_id: dog.id, weighed_on: shift(day, -400), weight_lb: 98.25 })
  const weight = await addWeight(request, { dog_id: dog.id, weighed_on: day, weight_lb: 120.75 })
  return { day, dog, second, empty, rabies, event, overdue, drops, visit, file, weight, old, archived }
}

export type Long = Awaited<ReturnType<typeof seedLong>>
