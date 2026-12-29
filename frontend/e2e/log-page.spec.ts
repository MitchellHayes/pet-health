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
import { seedLong } from './longNames.ts'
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
  await field(line, 'Given').fill(given)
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
  await field(page, 'Clinic for all of them').fill('Test Vet')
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
  await field(row(page, 2), 'Given').fill(shift(day, 5))
  await button(page, 'Save 2 records').click()
  await expect(field(row(page, 2), 'Given')).toHaveAttribute('aria-invalid', 'true')
  await expect(field(row(page, 2), 'Given')).toBeFocused()
  await expect(field(row(page, 1), 'Given')).not.toHaveAttribute('aria-invalid', 'true')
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
  await button(page, 'Make the page larger').click()
  await expect(page.getByRole('dialog', { name: 'history.pdf' })).toBeVisible()
  await expectAccessible(page)
})

test('dates stay clear of the edge of their card', async ({ page, request }) => {
  const { file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    for (const label of ['Given', 'Next due']) {
      const control = field(row(page, 1), label)
      // While it is typed the control itself shows, with the browser's own icon.
      for (const state of ['shown', 'typed']) {
        if (state === 'typed') await control.focus()
        const own = control.locator('xpath=../..')
        const [inner, middle, outer] = await Promise.all(
          [control, own, row(page, 1)].map(async (each) => (await each.boundingBox())!),
        )
        const right = (box: { x: number; width: number }) => box.x + box.width
        expect(right(middle) - right(inner), `${label} at ${width}px, ${state}`).toBeGreaterThanOrEqual(12)
        expect(right(outer) - right(middle), `${label}'s field at ${width}px`).toBeGreaterThanOrEqual(12)
      }
    }
  }
})

test('dates are side by side where both fit, and one under the other where not', async ({ page, request }) => {
  const { file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  const places = async () => {
    const [given, due] = [field(row(page, 1), 'Given'), field(row(page, 1), 'Next due')]
    return { given: (await given.boundingBox())!, due: (await due.boundingBox())! }
  }
  const beside = await places()
  expect(beside.due.y).toBe(beside.given.y)
  expect(beside.due.x).toBeGreaterThan(beside.given.x + beside.given.width)
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  const under = await places()
  expect(under.due.y).toBeGreaterThanOrEqual(under.given.y + under.given.height)
  expect(under.due.x).toBe(under.given.x)
})

test('two rows for one vaccine are told apart, and a single row has no x', async ({ page, request }) => {
  const { day, file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await fill(page, 1, { vaccine: 'Lyme', given: day })
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0)
  await button(page, 'Add another').click()
  // The new row takes focus a moment later, which mustn't happen in the middle of what follows.
  await expect(field(row(page, 2), 'Vaccine')).toBeFocused()
  await field(row(page, 2), 'Vaccine').selectOption('Lyme')
  await field(row(page, 2), 'Given').fill(shift(day, -400))
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(2)
  // The mark for a missing date, beside the words for it.
  const undated = page.getByRole('paragraph').filter({ hasText: '1 vaccine has no due date' })
  await expect(undated.locator('svg.date_needed')).toBeVisible()
  // It is right after the list, for the eye and for Tab.
  await field(row(page, 1), 'Vaccine').focus()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Remove record 1')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Add another')).toBeFocused()
  await expect(field(row(page, 1), 'Given')).toHaveValue(shift(day, -400))
})

test('the longest names, and a new vaccine inside a row, are well built', async ({ page, request }) => {
  const { file, rabies } = await seedLong(request)
  await page.goto(`/documents/${file.id}/log`)
  await expect(page.getByRole('img')).toHaveCount(10)
  await field(page, 'Vaccine').selectOption(String(rabies.id))
  await button(page, 'Add another').click()
  await field(row(page, 2), 'Vaccine').selectOption('Add new…')
  const adding = row(page, 2).getByRole('group', { name: 'New vaccine' })
  await expect(field(adding, 'Name')).toBeVisible()
  await button(page, 'Save 2 records').click()
  await expect(row(page, 2)).toContainText('Choose a vaccine, or add a new one')
  await expectAccessible(page)
  await expectWellBuilt(page)
})

const strip = (page: Page) => page.locator('.page-strip')
const SIZES = [
  { width: 390, height: 844, text: '100%', pinned: true },
  { width: 375, height: 667, text: '100%', pinned: true },
  { width: 320, height: 568, text: '100%', pinned: false },
  { width: 390, height: 844, text: '200%', pinned: false },
]

for (const { width, height, text, pinned } of SIZES) {
  const where = `at ${width} by ${height} and ${text}`
  test(`the page ${pinned ? 'stays in view' : 'scrolls away'} ${where}`, async ({ page, request }) => {
    const { day, file } = await seed(request)
    await page.setViewportSize({ width, height })
    await page.goto(`/documents/${file.id}/log`)
    await expect(page.getByRole('img')).toHaveCount(2)
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), text)
    for (let number = 1; number <= 10; number++) {
      await fill(page, number, { vaccine: NAMES[number % 5], given: shift(day, -number) })
    }
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const box = (await strip(page).boundingBox())!
    expect(box.height).toBeLessThanOrEqual(height / 3 + 0.5)
    if (pinned) expect(box.y).toBe(0)
    else expect(box.y + box.height).toBeLessThan(0)
    if (!pinned) return

    // Whatever takes focus is clear of it, in both directions.
    const covered = () =>
      page.evaluate(() => {
        const strip = document.querySelector('.page-strip')!
        const focused = document.activeElement!
        if (!focused.closest('form')) return null
        const over = strip.getBoundingClientRect().bottom - focused.getBoundingClientRect().top
        return over > 0.5 ? `${focused.getAttribute('name') ?? focused.textContent} by ${over}px` : null
      })
    await button(page, 'Save 10 records').focus()
    for (const key of ['Shift+Tab', 'Tab']) {
      for (let press = 0; press < 90; press++) {
        await page.keyboard.press(key)
        expect(await covered(), `${key}, press ${press}`).toBeNull()
      }
    }

    // So are the first error and a new row.
    await field(row(page, 2), 'Given').fill('')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await button(page, 'Save 10 records').click()
    await expect(field(row(page, 2), 'Given')).toBeFocused()
    expect(await covered()).toBeNull()
    await button(page, 'Add another').click()
    await expect(field(row(page, 11), 'Vaccine')).toBeFocused()
    expect(await covered()).toBeNull()
  })
}

test('the page scrolls by itself, and its end does not move the form', async ({ page, request }) => {
  const { file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await expect(page.getByRole('img')).toHaveCount(2)
  const own = page.getByRole('group', { name: 'The page' })
  await own.hover()
  for (let turn = 0; turn < 12; turn++) await page.mouse.wheel(0, 400)
  await expect
    .poll(() => own.evaluate((each) => each.scrollHeight - each.clientHeight - each.scrollTop))
    .toBeLessThanOrEqual(1)
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
})

test('a message shows at the bottom, not over the page', async ({ page, request }) => {
  const { file } = await seed(request)
  await page.goto(`/documents/${file.id}/log`)
  await field(page, 'Vaccine').selectOption('Add new…')
  await field(page, 'Name').fill('Influenza')
  await button(page, 'Add vaccine').click()
  await expect(message(page)).toHaveText('Added Influenza')
  const [shown, page_] = [(await message(page).boundingBox())!, (await strip(page).boundingBox())!]
  expect(shown.y).toBeGreaterThan(page_.y + page_.height)
  expect(shown.y).toBeGreaterThan(422)
  await button(page, 'Save 1 record').click({ trial: true })
})
