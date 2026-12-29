import type { APIRequestContext, Locator, Page } from '@playwright/test'

import type { CareEvent, CareItem } from '../src/types.ts'
import {
  addDocument,
  addDog,
  addEvent,
  addItem,
  expect,
  expectAccessible,
  list,
  pdf,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'
import { expectWellBuilt } from './measure.ts'

test.beforeEach(({ request }) => reset(request))

const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true })
const message = (page: Page) => page.getByRole('status')
const row = (page: Page, number: number) =>
  page.getByRole('group', { name: `Record ${number}`, exact: true })
const field = (within: Page | Locator, label: string) => within.getByLabel(label, { exact: true })
const events = (request: APIRequestContext) => list<CareEvent>(request, '/care-events')
const BATCH = '**/api/care-events/batch'

const NAMES = ['Rabies', 'Lyme', 'Bordetella', 'Leptospirosis', 'Distemper']

async function seed(request: APIRequestContext) {
  const day = await today(request)
  const dog = await addDog(request)
  const items: CareItem[] = []
  for (const name of NAMES) {
    items.push(await addItem(request, { dog_id: dog.id, name, is_rabies: name === 'Rabies' }))
  }
  const file = await addDocument(request, dog.id, 'history.pdf', pdf(2, 'Vaccine history'))
  return { day, dog, items, file }
}

type Typed = { vaccine: string; given: string; due?: string; tag?: string }

async function fill(page: Page, number: number, { vaccine, given, due, tag }: Typed) {
  if (number > 1) await button(page, 'Add another').click()
  const line = row(page, number)
  await field(line, 'Vaccine').selectOption(vaccine)
  await field(line, 'Date given').fill(given)
  if (due) await field(line, 'Next due').fill(due)
  if (tag) await field(line, 'Tag number').fill(tag)
}

test('eight doses of five vaccines are logged from one page', async ({ page, request }) => {
  const { day, dog, file } = await seed(request)
  const ago = (days: number) => shift(day, -days)
  const doses: Typed[] = [
    { vaccine: 'Rabies', given: ago(10), due: shift(day, 1000), tag: 'T-9' },
    { vaccine: 'Rabies', given: ago(400) },
    { vaccine: 'Lyme', given: ago(10), due: shift(day, 355) },
    { vaccine: 'Lyme', given: ago(400) },
    { vaccine: 'Bordetella', given: ago(10) },
    { vaccine: 'Bordetella', given: ago(400), due: ago(35) },
    { vaccine: 'Leptospirosis', given: ago(10) },
    { vaccine: 'Distemper', given: ago(10), due: shift(day, 90) },
  ]
  await page.goto(`/documents/${file.id}`)
  await page.getByRole('link', { name: 'Log vaccines from this page' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Log vaccines for Takumi')
  await expect(page.getByRole('img')).toHaveCount(2)
  for (const [index, dose] of doses.entries()) await fill(page, index + 1, dose)
  await field(page, 'Clinic').fill('Test Vet')
  // An older due date doesn't count, only the one from the latest day.
  await expect(page.getByText('2 vaccines have no due date and will say "Date needed".')).toBeVisible()
  await button(page, 'Save 8 records').click()

  await expect(message(page)).toContainText('Saved 8 records for Takumi')
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  const saved = await events(request)
  expect(saved).toHaveLength(8)
  expect(saved.every((each) => each.document?.id === file.id && each.clinic === 'Test Vet')).toBe(true)
  expect(saved.filter((each) => each.tag_number).map((each) => each.tag_number)).toEqual(['T-9'])
  const items = await list<CareItem>(request, '/care-items')
  expect(Object.fromEntries(items.map((each) => [each.name, each.next_due]))).toEqual({
    Rabies: shift(day, 1000),
    Lyme: shift(day, 355),
    Bordetella: null,
    Leptospirosis: null,
    Distemper: shift(day, 90),
  })

  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: 8 records for Takumi.')
  expect(await events(request)).toEqual([])
  // It was there before, so it stays.
  expect((await request.get(`/api/documents/${file.id}`)).ok()).toBe(true)
})

test('one bad row saves nothing, and its field is marked', async ({ page, request }) => {
  const { day, file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await fill(page, 1, { vaccine: 'Lyme', given: day })
  await button(page, 'Add another').click()
  await expect(field(row(page, 2), 'Vaccine')).toBeFocused()
  await button(page, 'Save 2 records').click()
  await expect(field(row(page, 2), 'Vaccine')).toBeFocused()
  await expect(row(page, 2)).toContainText('Choose a vaccine, or add a new one')

  // This one is for the server to refuse.
  await field(row(page, 2), 'Vaccine').selectOption('Rabies')
  await field(row(page, 2), 'Date given').fill(shift(day, 5))
  await button(page, 'Save 2 records').click()
  await expect(field(row(page, 2), 'Date given')).toHaveAttribute('aria-invalid', 'true')
  await expect(field(row(page, 2), 'Date given')).toBeFocused()
  await expect(field(row(page, 1), 'Date given')).not.toHaveAttribute('aria-invalid', 'true')
  expect(await events(request)).toEqual([])

  await button(page, 'Remove record 2').click()
  await expect(button(page, 'Add another')).toBeFocused()
  await button(page, 'Save 1 record').click()
  await expect(message(page)).toContainText('Saved 1 record for Takumi')
  expect(await events(request)).toHaveLength(1)
})

for (const reload of [false, true]) {
  test(`a lost answer logs nothing twice${reload ? ', even after a reload' : ''}`, async ({
    page,
    request,
  }) => {
    const { day, items, file } = await seed(request)
    // An older record of the same day isn't mistaken for the saved one.
    await addEvent(request, { care_item_id: items[1].id, given_on: day, document_id: file.id })
    let listed = true
    await page.route(BATCH, async (route) => {
      await route.fetch()
      listed = false
      await route.abort()
    })
    await page.route('**/api/care-events?*', (route) => (listed ? route.continue() : route.abort()))
    await page.goto(`/documents/${file.id}/log`)
    await fill(page, 1, { vaccine: 'Lyme', given: day })
    await expect(row(page, 1)).toContainText('Already logged for that day')
    await fill(page, 2, { vaccine: 'Rabies', given: day })
    await button(page, 'Save 2 records').click()
    await expect(page.locator('form [role=alert]')).toContainText("Couldn't confirm they were saved")

    listed = true
    await page.unroute(BATCH)
    if (reload) {
      await page.reload()
      await expect(field(row(page, 2), 'Vaccine')).toHaveValue(String(items[0].id))
    }
    await button(page, 'Save 2 records').click()
    await expect(message(page)).toContainText('Saved 2 records for Takumi')
    expect(await events(request)).toHaveLength(3)
  })
}

test('what the other person just logged is pointed out before saving', async ({ page, request }) => {
  const { day, items, file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await fill(page, 1, { vaccine: 'Lyme', given: day })
  await addEvent(request, { care_item_id: items[1].id, given_on: day })
  await button(page, 'Save 1 record').click()

  await expect(page.getByRole('alert')).toContainText('Something was just logged')
  await expect(row(page, 1)).toContainText('Already logged for that day')
  expect(await events(request)).toHaveLength(1)
})

test('undo that fails halfway says what is left, and can go on', async ({ page, request }) => {
  const { day, file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await fill(page, 1, { vaccine: 'Lyme', given: day })
  await fill(page, 2, { vaccine: 'Rabies', given: day })
  await fill(page, 3, { vaccine: 'Distemper', given: day })
  await button(page, 'Save 3 records').click()
  await expect(message(page)).toContainText('Saved 3 records')

  let deletes = 0
  await page.route('**/api/care-events/*', (route) =>
    route.request().method() === 'DELETE' && deletes++ > 0 ? route.abort() : route.continue(),
  )
  await button(page, 'Undo').click()
  await expect(message(page)).toContainText('2 records for Takumi may still be saved')
  expect(await events(request)).toHaveLength(2)
  await page.unroute('**/api/care-events/*')
  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: 2 records for Takumi.')
  expect(await events(request)).toEqual([])
})

test('a half-filled vaccine goes along, and undo also deletes its new file', async ({ page, request }) => {
  const { day, dog, items } = await seed(request)
  await page.goto(`/add?type=shot&dog=${dog.id}&item=${items[0].id}`)
  await field(page, 'Tag number').fill('T-1')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'new.pdf', mimeType: 'application/pdf', buffer: pdf() })
  await page.getByRole('link', { name: 'Log more vaccines from this page' }).click()

  await expect(field(row(page, 1), 'Vaccine')).toHaveValue(String(items[0].id))
  await expect(field(row(page, 1), 'Tag number')).toHaveValue('T-1')
  await fill(page, 2, { vaccine: 'Lyme', given: day })
  await button(page, 'Save 2 records').click()
  await expect(message(page)).toContainText('Saved 2 records')
  expect(await list(request, `/documents?dog_id=${dog.id}`)).toHaveLength(1)
  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: 2 records for Takumi.')
  expect(await list(request, `/documents?dog_id=${dog.id}`)).toEqual([])
})

test('a new vaccine can be added in a row, and typing outlasts a reload', async ({ page, request }) => {
  const { day, file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await fill(page, 1, { vaccine: 'Lyme', given: day, due: shift(day, 300) })
  await button(page, 'Add another').click()
  await field(row(page, 2), 'Vaccine').selectOption('Add new…')
  const adding = page.getByRole('group', { name: 'New vaccine' })
  await field(adding, 'Name').fill('Influenza')
  await button(adding, 'Add vaccine').click()
  await expect(field(row(page, 2), 'Vaccine').locator('option:checked')).toHaveText('Influenza')

  await page.reload()
  await expect(field(row(page, 1), 'Next due')).toHaveValue(shift(day, 300))
  await button(page, 'Save 2 records').click()
  await expect(message(page)).toContainText('Saved 2 records')
  expect(await events(request)).toHaveLength(2)
})

test('a file that is gone says so', async ({ page, request }) => {
  await seed(request)
  await page.goto('/documents/999999/log')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That file no longer exists')
})

test('the screen is well built with one row and with ten', async ({ page, request }) => {
  const { day, file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await fill(page, 1, { vaccine: 'Rabies', given: day })
  await expect(page.getByRole('img')).toHaveCount(2)
  await expectAccessible(page)
  await expectWellBuilt(page)
  for (let number = 2; number <= 10; number++) {
    await fill(page, number, { vaccine: NAMES[number % 5], given: shift(day, -number) })
  }
  await expectAccessible(page)
  await expectWellBuilt(page)
  await button(page, 'Make it larger').click()
  await expect(page.getByRole('dialog', { name: 'history.pdf' })).toBeVisible()
  await expectAccessible(page)
})

test('dates stay clear of the edge of their card', async ({ page, request }) => {
  const { file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    for (const label of ['Date given', 'Next due']) {
      const control = field(row(page, 1), label)
      const card = control.locator('xpath=../..')
      const [inner, outer] = [(await control.boundingBox())!, (await card.boundingBox())!]
      expect(outer.x + outer.width - (inner.x + inner.width), `${label} at ${width}px`).toBeGreaterThanOrEqual(12)
    }
  }
})
