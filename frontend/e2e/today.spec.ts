import type { APIRequestContext, Page } from '@playwright/test'

import { shortDay } from '../src/dates.ts'
import type { CareEvent, CareItem, Today } from '../src/types.ts'
import {
  addDog,
  addEvent,
  addItem,
  expect,
  expectAccessible,
  list,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

test.beforeEach(({ request }) => reset(request))

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const message = (page: Page) => page.getByRole('status')
const markButton = (page: Page) => page.getByRole('button', { name: /^Mark given/ })
const logLinks = (page: Page) => page.getByRole('link', { name: /^Log it/ })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true })
const rows = (page: Page, section: string) =>
  page.getByRole('region', { name: section }).getByRole('listitem')

const events = (request: APIRequestContext) => list<CareEvent>(request, '/care-events')
const items = (request: APIRequestContext) => list<CareItem>(request, '/care-items')
const dues = async (request: APIRequestContext) =>
  (await items(request)).map((item) => item.next_due)

async function answer(request: APIRequestContext): Promise<Today> {
  return (await request.get('/api/today')).json()
}

/** A med that Takumi and Enzo share, due in 4 days. */
async function seedPair(
  request: APIRequestContext,
  repeat: Partial<CareItem> = { repeat_every: 1, repeat_unit: 'month' },
) {
  const day = await today(request)
  const takumi = await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  const fields = { kind: 'med' as const, name: 'Chew', initial_next_due: shift(day, 4), ...repeat }
  const first = await addItem(request, { dog_id: takumi.id, ...fields })
  const second = await addItem(request, { dog_id: enzo.id, ...fields })
  return { day, takumi, enzo, first, second }
}

/** The date the server suggests after giving the first upcoming med today. */
async function suggested(request: APIRequestContext): Promise<string> {
  return (await answer(request)).upcoming[0].items[0].suggested_next_due!
}

/** Fails the saving of one item's events, as a dropped connection or an expired session would. */
async function failPosts(page: Page, itemId: number, how: 'offline' | 'expired' = 'offline') {
  await page.route('**/api/care-events', (route) => {
    if (route.request().postDataJSON()?.care_item_id !== itemId) return route.continue()
    return how === 'offline' ? route.abort() : route.fulfill({ status: 401, json: {} })
  })
}

/** Holds every save until `release` is called. */
async function holdPosts(page: Page) {
  let release!: () => void
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/care-events', async (route) => {
    await released
    await route.continue()
  })
  return release
}

test('an overdue shot leads the screen, with a way to log it', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, {
    dog_id: dog.id,
    name: 'Bordetella',
    initial_next_due: shift(day, -6),
  })

  await page.goto('/')

  await expect(heading(page)).toHaveText('One shot is overdue')
  await expect(page.getByRole('region', { name: 'Overdue' }).getByRole('strong')).toHaveText(
    'Bordetella for Takumi',
  )
  await expect(page.getByText('Overdue by 6 days')).toBeVisible()
  await expect(markButton(page)).toHaveCount(0)
  await logLinks(page).click()
  await expect(page).toHaveURL(`/add?type=shot&dog=${dog.id}&item=${item.id}`)
})

test('the date, a ring for each dog and the way to Settings', async ({ page, request }) => {
  const day = await today(request)
  const takumi = await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  const shot = await addItem(request, { dog_id: takumi.id, name: 'Rabies' })
  await addEvent(request, {
    care_item_id: shot.id,
    given_on: day,
    next_due_as_printed: shift(day, 365),
  })
  await addItem(request, { dog_id: takumi.id, name: 'DHPP' })

  await page.goto('/')

  const written = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day))
  await expect(page.getByText(written, { exact: true })).toBeVisible()
  const ring = page.getByRole('link', { name: 'Takumi, 1 of 2 shots current', exact: true })
  await expect(ring).toHaveAttribute('href', `/dogs/${takumi.id}`)
  await expect(ring).toContainText('1 of 2 shots current')
  const empty = page.getByRole('link', { name: 'Enzo, No shots yet', exact: true })
  await expect(empty).toHaveAttribute('href', `/dogs/${enzo.id}`)
  await expect(empty).toContainText('No shots yet')

  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page).toHaveURL('/settings')
})

test('one tap logs a shared med for both dogs, and Undo takes it back', async ({ page, request }) => {
  const { day } = await seedPair(request)
  const next = await suggested(request)
  await page.goto('/')
  await expect(rows(page, 'Coming up')).toHaveCount(1)
  await expect(rows(page, 'Coming up')).toContainText('Both dogs, in 4 days')

  await markButton(page).click()

  await expect(message(page)).toHaveText(`Chew logged for both dogs. Next due ${shortDay(next)}.`)
  await expect(rows(page, 'Coming up')).toHaveCount(0)
  await expect(heading(page)).toBeFocused()
  expect(await events(request)).toMatchObject([
    { given_on: day, next_due_as_printed: next },
    { given_on: day, next_due_as_printed: next },
  ])

  await undo(page).click()

  await expect(rows(page, 'Coming up')).toContainText('Both dogs, in 4 days')
  await expect(message(page)).toHaveText('Undone: Chew for both dogs.')
  expect(await events(request)).toEqual([])
  expect(await dues(request)).toEqual([shift(day, 4), shift(day, 4)])
})

// Weekly, so that the row and its button are still there once the dose is saved.
test('a double tap logs one event per dog', async ({ page, request }) => {
  await seedPair(request, { repeat_every: 1, repeat_unit: 'week' })
  await page.goto('/')

  await markButton(page).dblclick()

  await expect(message(page)).toContainText('Chew logged')
  await expect(rows(page, 'Coming up')).toContainText('in 7 days')
  expect(await events(request)).toHaveLength(2)

  // A slower second tap, which the phone still counts as part of the first.
  await expect(markButton(page)).not.toHaveAttribute('aria-disabled', 'true')
  await markButton(page).dispatchEvent('click', { detail: 2 })
  await page.waitForLoadState('networkidle')
  expect(await events(request)).toHaveLength(2)
})

test('a second tap while saving does nothing, even after leaving and coming back', async ({
  page,
  request,
}) => {
  await seedPair(request)
  const release = await holdPosts(page)
  await page.goto('/')

  await markButton(page).click()
  const busy = page.getByRole('button', { name: /^Saving/ })
  await busy.click({ force: true })

  const tabs = page.getByRole('navigation', { name: 'Main' })
  await tabs.getByRole('link', { name: 'Dogs' }).click()
  await tabs.getByRole('link', { name: 'Today' }).click()
  await markButton(page).click({ force: true })
  release()

  await expect.poll(async () => (await events(request)).length).toBe(2)
  await expect(message(page)).toContainText('Chew logged')
  // Long enough for any second tap's save to have arrived.
  await page.waitForLoadState('networkidle')
  expect(await events(request)).toHaveLength(2)
})

test('logs nothing when the other person already has', async ({ page, request }) => {
  const { day, first, second } = await seedPair(request)
  await page.goto('/')
  await expect(markButton(page)).toBeVisible()
  for (const item of [first, second]) {
    await addEvent(request, {
      care_item_id: item.id,
      given_on: day,
      next_due_as_printed: shift(day, 40),
    })
  }

  await markButton(page).click()

  await expect(message(page)).toHaveText('This has already been updated. Nothing was logged.')
  await expect(undo(page)).toHaveCount(0)
  await expect(rows(page, 'Coming up')).toHaveCount(0)
  expect(await events(request)).toHaveLength(2)
})

test('names the dog that was not saved, and leaves only that one', async ({ page, request }) => {
  const { second } = await seedPair(request)
  await failPosts(page, second.id)
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText(
    'Saved for Takumi, but not for Enzo. Try again for Enzo.',
  )
  await expect(undo(page)).toBeVisible()
  await expect(rows(page, 'Coming up')).toHaveCount(1)
  await expect(rows(page, 'Coming up')).toContainText('Enzo, in 4 days')
  await expect(rows(page, 'Coming up')).not.toContainText('Takumi')
  expect(await events(request)).toHaveLength(1)
})

test('claims nothing when nothing could be saved', async ({ page, request }) => {
  await seedPair(request)
  await page.route('**/api/care-events', (route) => route.abort())
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText(
    "Couldn't confirm it saved. Check the list before trying again.",
  )
  await expect(undo(page)).toHaveCount(0)
  await expect(markButton(page)).toContainText('Mark given')
  await expect(markButton(page)).not.toHaveAttribute('aria-disabled', 'true')
})

test('an expired session still reports, and can undo, what was saved', async ({ page, request }) => {
  const { second } = await seedPair(request)
  await failPosts(page, second.id, 'expired')
  await page.goto('/')

  await markButton(page).click()

  await expect(page.getByRole('region', { name: 'Your session has expired' })).toBeFocused()
  await expect(message(page)).toHaveText(
    'Saved for Takumi, but not for Enzo. Try again for Enzo.',
  )
  await undo(page).click()
  await expect(message(page)).toHaveText('Undone: Chew for Takumi.')
  expect(await events(request)).toEqual([])
})

test('an Undo that partly fails says what is still logged, and can be tried again', async ({
  page,
  request,
}) => {
  const { second } = await seedPair(request)
  await page.goto('/')
  await markButton(page).click()
  await expect(undo(page)).toBeVisible()
  const stuck = (await events(request)).find((event) => event.care_item_id === second.id)!
  let refuse = true
  await page.route(`**/api/care-events/${stuck.id}`, (route) =>
    refuse ? route.fulfill({ status: 500, json: {} }) : route.continue(),
  )

  await undo(page).click()

  await expect(message(page)).toHaveText(
    "Couldn't undo it all. Chew is still logged for Enzo.",
  )
  expect(await events(request)).toMatchObject([{ id: stuck.id }])
  await expect(rows(page, 'Coming up')).toContainText('Takumi, in 4 days')

  refuse = false
  await undo(page).click()

  await expect(message(page)).toHaveText('Undone: Chew for Enzo.')
  expect(await events(request)).toEqual([])
})

test('an Undo with no answer does not say whether it is still logged', async ({ page, request }) => {
  await seedPair(request)
  await page.goto('/')
  await markButton(page).click()
  await expect(undo(page)).toBeVisible()
  await page.route('**/api/care-events/*', (route) => route.abort())

  await undo(page).click()

  await expect(message(page)).toHaveText(
    "Couldn't confirm the undo. Chew may still be logged for Takumi and Enzo.",
  )
  await expect(undo(page)).toBeVisible()
})

test('nothing can be marked given while an Undo is under way', async ({ page, request }) => {
  await seedPair(request, { repeat_every: 1, repeat_unit: 'week' })
  await page.goto('/')
  await markButton(page).click()
  await expect(undo(page)).toBeVisible()
  let release!: () => void
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/care-events/*', async (route) => {
    await released
    await route.continue()
  })

  await undo(page).click()

  await expect(markButton(page)).toHaveAttribute('aria-disabled', 'true')
  release()
  await expect(message(page)).toHaveText('Undone: Chew for both dogs.')
  await expect(markButton(page)).not.toHaveAttribute('aria-disabled', 'true')
})

// Two events on one day keep the earlier next date, so Takumi's stays where it is.
test('gives each dog its own next date when the server does', async ({ page, request }) => {
  const { day, first } = await seedPair(request)
  await addEvent(request, {
    care_item_id: first.id,
    given_on: day,
    next_due_as_printed: shift(day, 4),
  })
  const next = await suggested(request)
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText(
    `Chew logged for both dogs. Next due ${shortDay(shift(day, 4))} for Takumi, ` +
      `${shortDay(next)} for Enzo.`,
  )
})

test('shots and meds that do not repeat are logged on the Add screen', async ({ page, request }) => {
  const { day, takumi, enzo, first, second } = await seedPair(request, {})
  const shot = await addItem(request, {
    dog_id: takumi.id,
    name: 'DHPP',
    initial_next_due: shift(day, 14),
  })

  await page.goto('/')

  await expect(rows(page, 'Coming up')).toHaveCount(2)
  await expect(markButton(page)).toHaveCount(0)
  const links = await logLinks(page).all()
  expect(await Promise.all(links.map((link) => link.getAttribute('href')))).toEqual([
    `/add?type=med&dog=${takumi.id}&item=${first.id}`,
    `/add?type=med&dog=${enzo.id}&item=${second.id}`,
    `/add?type=shot&dog=${takumi.id}&item=${shot.id}`,
  ])
  await expect(links[0]).toContainText('Log it for Takumi')
  await expect(links[1]).toContainText('Log it for Enzo')
})

test('an item with no date is listed as needing one', async ({ page, request }) => {
  const dog = await addDog(request)
  const item = await addItem(request, { dog_id: dog.id, name: 'Rabies' })

  await page.goto('/')

  await expect(rows(page, 'Needs a due date')).toContainText('Rabies')
  await expect(rows(page, 'Needs a due date')).toContainText('Takumi, date needed')
  await expect(logLinks(page)).toHaveAttribute(
    'href',
    `/add?type=shot&dog=${dog.id}&item=${item.id}`,
  )
  await expect(page.getByText('Nothing due in the next 30 days')).toHaveCount(0)
})

test('all clear, with what comes next', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)

  await page.goto('/')
  await expect(page.getByText('Nothing due in the next 30 days')).toBeVisible()
  await expect(page.getByText(/^Next:/)).toHaveCount(0)

  const later = shift(day, 200)
  await addItem(request, { dog_id: dog.id, name: 'Rabies', initial_next_due: later })
  await page.reload()

  const written = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(later))
  await expect(page.getByText(`Next: Rabies for Takumi, ${written}`)).toBeVisible()
  await expect(page.getByText('Nothing due in the next 30 days')).toBeVisible()
  await expectAccessible(page)
})

test('every kind of row is accessible', async ({ page, request }) => {
  const { day, takumi, enzo } = await seedPair(request)
  await addItem(request, {
    dog_id: takumi.id,
    name: 'Bordetella',
    initial_next_due: shift(day, -6),
  })
  await addItem(request, {
    dog_id: enzo.id,
    kind: 'med',
    name: 'Flea drops',
    initial_next_due: shift(day, -1),
    repeat_every: 1,
    repeat_unit: 'month',
  })
  await addItem(request, { dog_id: enzo.id, name: 'Rabies' })
  await addItem(request, { dog_id: enzo.id, name: 'DHPP', initial_next_due: shift(day, 14) })
  await addItem(request, {
    dog_id: takumi.id,
    kind: 'med',
    name: 'Ear drops',
    initial_next_due: shift(day, 20),
  })

  await page.goto('/')
  await expect(markButton(page)).toHaveCount(2)
  await expect(logLinks(page)).toHaveCount(4)
  await expectAccessible(page)

  await markButton(page).first().click()
  await expect(undo(page)).toBeVisible()
  await expectAccessible(page)
})
