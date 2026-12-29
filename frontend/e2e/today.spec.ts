import type { APIRequestContext, Page, Route } from '@playwright/test'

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

test('one overdue vaccine is the headline, with the main button to log it', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, {
    dog_id: dog.id,
    name: 'Bordetella',
    initial_next_due: shift(day, -6),
  })

  await page.goto('/')

  await expect(heading(page)).toHaveText("Takumi's Bordetella is 6 days late")
  // Color is not the only sign.
  await expect(page.getByText('Overdue', { exact: true })).toBeVisible()
  // The headline has said it, so it is not in a list as well.
  await expect(page.getByRole('region', { name: 'Overdue' })).toHaveCount(0)
  await expect(markButton(page)).toHaveCount(0)
  await page.getByRole('link', { name: 'Log the vaccine Bordetella for Takumi' }).click()
  await expect(page).toHaveURL(`/add?type=shot&dog=${dog.id}&item=${item.id}`)
})

test('an overdue med that does not repeat is logged on the Add screen', async ({ page, request }) => {
  const { takumi, enzo, first, second } = await seedPair(request, {
    initial_next_due: shift(await today(request), -2),
  })
  await page.goto('/')

  await expect(heading(page)).toHaveText("Both dogs' Chew is 2 days late")
  const links = page.getByRole('link', { name: /^Log the med/ })
  await expect(links).toHaveText(['Log the med for Takumi Chew', 'Log the med for Enzo Chew'])
  await expect(links.first()).toHaveAttribute('href', `/add?type=med&dog=${takumi.id}&item=${first.id}`)
  await expect(links.last()).toHaveAttribute('href', `/add?type=med&dog=${enzo.id}&item=${second.id}`)
})

test('the main button logs an overdue med once, though it was tapped twice', async ({ page, request }) => {
  const { day } = await seedPair(request, {
    repeat_every: 1,
    repeat_unit: 'month',
    initial_next_due: shift(await today(request), -1),
  })
  // It moves up into the main button's place.
  await addItem(request, {
    dog_id: (await items(request))[0].dog_id,
    kind: 'med',
    name: 'Drops',
    initial_next_due: shift(day, 3),
    repeat_every: 1,
    repeat_unit: 'day',
  })
  await page.goto('/')
  await expect(heading(page)).toHaveText("Both dogs' Chew is 1 day late")

  await page.getByRole('button', { name: 'Mark given Chew for both dogs' }).dblclick()

  await expect(message(page)).toContainText('Chew logged for both dogs.')
  await expect(heading(page)).toHaveText(/^Nothing due until /)
  await expect(heading(page)).toBeFocused()
  expect(await events(request)).toHaveLength(2)
  await undo(page).click()
  await expect(message(page)).toHaveText('Undone: Chew for both dogs.')
  await expect(heading(page)).toHaveText("Both dogs' Chew is 1 day late")
  expect(await events(request)).toEqual([])
})

test('the main button does nothing while the phone is offline', async ({ page, context, request }) => {
  await seedPair(request, {
    repeat_every: 1,
    repeat_unit: 'month',
    initial_next_due: shift(await today(request), -1),
  })
  await page.goto('/')
  await expect(markButton(page)).toHaveAttribute('aria-disabled', 'false')
  // The proof is being saved meanwhile. An answer still on its way would say there is a connection.
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await expect(markButton(page)).toHaveAttribute('aria-disabled', 'true')
  await markButton(page).dispatchEvent('click')
  await context.setOffline(false)
  await expect(markButton(page)).toHaveAttribute('aria-disabled', 'false')
  expect(await events(request)).toEqual([])
})

test('several overdue things are counted, each with its own button', async ({ page, request }) => {
  const { day, takumi } = await seedPair(request, {
    repeat_every: 1,
    repeat_unit: 'month',
    initial_next_due: shift(await today(request), -1),
  })
  await addItem(request, { dog_id: takumi.id, name: 'Rabies', initial_next_due: shift(day, -6) })
  await page.goto('/')

  await expect(heading(page)).toHaveText('Two things are overdue')
  await expect(rows(page, 'Overdue')).toHaveCount(2)
  await expect(rows(page, 'Overdue').first()).toContainText('Takumi, overdue by 6 days')
  await expect(rows(page, 'Overdue').first().getByRole('link', { name: /^Log it/ })).toBeVisible()
  await expect(rows(page, 'Overdue').last().getByRole('button', { name: /^Mark given/ })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Log the/ })).toHaveCount(0)
})

test('the date, a tile for each dog and the way to Settings', async ({ page, request }) => {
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
  const tile = page.getByRole('link', { name: 'Takumi, 1 of 2 current', exact: true })
  await expect(tile).toHaveAttribute('href', `/dogs/${takumi.id}`)
  await expect(tile).toContainText('1 of 2 current')
  const empty = page.getByRole('link', { name: 'Enzo, No vaccines yet', exact: true })
  await expect(empty).toHaveAttribute('href', `/dogs/${enzo.id}`)
  await expect(empty).toContainText('No vaccines yet')
  await tile.click()
  await expect(heading(page)).toHaveText('Takumi')
  await page.goBack()

  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page).toHaveURL('/settings')
})

test('a tile has a part for each vaccine, and one bar above eight', async ({ page, request }) => {
  const day = await today(request)
  const takumi = await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  const give = async (dog_id: number, name: string, due: number | null) => {
    const item = await addItem(request, { dog_id, name })
    const next_due_as_printed = due === null ? null : shift(day, due)
    await addEvent(request, { care_item_id: item.id, given_on: shift(day, -30), next_due_as_printed })
  }
  await give(takumi.id, 'No date', null)
  await give(takumi.id, 'Late', -2)
  await give(takumi.id, 'Soon', 5)
  // A date alone is no record.
  await addItem(request, { dog_id: takumi.id, name: 'Never given', initial_next_due: shift(day, 90) })
  for (let each = 1; each <= 8; each++) await give(enzo.id, `Vaccine ${each}`, 200)
  await page.goto('/')

  const parts = (name: string) =>
    page
      .getByRole('link', { name, exact: true })
      .locator('.vaccine-bar span')
      .evaluateAll((all) => all.map((part) => [part.className, Math.round(part.getBoundingClientRect().width)]))
  const names = async (name: string) => (await parts(name)).map(([standing]) => standing)
  await expect(page.getByRole('link', { name: 'Takumi, 1 of 4 current', exact: true })).toBeVisible()
  expect(await names('Takumi, 1 of 4 current')).toEqual(['current', 'overdue', 'missing', 'missing'])
  expect(await names('Enzo, All 8 current')).toEqual(Array(8).fill('current'))

  await addItem(request, { dog_id: enzo.id, name: 'Vaccine 9' })
  await page.reload()
  await expect(page.getByRole('link', { name: 'Enzo, 8 of 9 current', exact: true })).toBeVisible()
  const [[first, long], [second, short], ...others] = await parts('Enzo, 8 of 9 current')
  expect([first, second, others]).toEqual(['current', 'missing', []])
  expect(Number(long) / Number(short)).toBeGreaterThan(7)
})

test('one tap logs a shared med for both dogs, and Undo takes it back', async ({ page, request }) => {
  const { day } = await seedPair(request)
  const next = await suggested(request)
  await page.goto('/')
  await expect(rows(page, 'Next 30 days')).toHaveCount(1)
  await expect(rows(page, 'Next 30 days')).toContainText('Both dogs, in 4 days')

  await markButton(page).click()

  await expect(message(page)).toHaveText(`Chew logged for both dogs. Next due ${shortDay(next)}.`)
  await expect(rows(page, 'Next 30 days')).toHaveCount(0)
  await expect(heading(page)).toBeFocused()
  expect(await events(request)).toMatchObject([
    { given_on: day, next_due_as_printed: next },
    { given_on: day, next_due_as_printed: next },
  ])

  await undo(page).click()

  await expect(rows(page, 'Next 30 days')).toContainText('Both dogs, in 4 days')
  await expect(message(page)).toHaveText('Undone: Chew for both dogs.')
  expect(await events(request)).toEqual([])
  expect(await dues(request)).toEqual([shift(day, 4), shift(day, 4)])
})

test('a double tap logs one event per dog, and nothing on the row that slides up', async ({
  page,
  request,
}) => {
  const { day, takumi } = await seedPair(request)
  await addItem(request, {
    dog_id: takumi.id,
    kind: 'med',
    name: 'Tablet',
    initial_next_due: shift(day, 9),
    repeat_every: 1,
    repeat_unit: 'month',
  })
  await page.goto('/')

  await markButton(page).first().dblclick()

  await expect(message(page)).toContainText('Chew logged')
  await expect(markButton(page)).toHaveCount(1)
  await expect(markButton(page)).not.toHaveAttribute('aria-disabled', 'true')
  // A slower second tap, which the phone still counts as part of the first.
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
  // The screen that comes back knows the save is still under way.
  await expect(busy).toHaveAttribute('aria-disabled', 'true')
  await busy.click({ force: true })
  release()
  // And it is the one that shows the result.
  await expect(rows(page, 'Next 30 days')).toHaveCount(0)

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
  await expect(rows(page, 'Next 30 days')).toHaveCount(0)
  expect(await events(request)).toHaveLength(2)
})

test('names the dog that was not saved, and leaves only that one', async ({ page, request }) => {
  const { first, second } = await seedPair(request)
  await failPosts(page, second.id)
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText(
    'Saved for Takumi, but not for Enzo. Try again for Enzo.',
  )
  await expect(undo(page)).toBeVisible()
  await expect(rows(page, 'Next 30 days')).toHaveCount(1)
  await expect(rows(page, 'Next 30 days')).toContainText('Enzo, in 4 days')
  await expect(rows(page, 'Next 30 days')).not.toContainText('Takumi')
  expect(await events(request)).toHaveLength(1)

  await page.unroute('**/api/care-events')
  await markButton(page).click()

  await expect(message(page)).toContainText('Chew logged for Enzo.')
  const saved = (await events(request)).map((event) => event.care_item_id)
  expect(saved.sort()).toEqual([first.id, second.id].sort())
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

for (const [how, fail] of [
  ['out of reach', (route: Route) => route.abort()],
  ['signed out', (route: Route) => route.fulfill({ status: 401, json: {} })],
] as const) {
  test(`nothing is sent when ${how} from the start, and it says so`, async ({ page, request }) => {
    await seedPair(request)
    await page.goto('/')
    await expect(markButton(page)).toBeVisible()
    await page.route('**/api/today', fail)

    await markButton(page).click()

    await expect(message(page)).toHaveText('Nothing was logged.')
    await expect(undo(page)).toHaveCount(0)
    const notice = page.getByRole('region', { name: 'Your session has expired' })
    await expect(notice).toHaveCount(how === 'signed out' ? 1 : 0)
    if (how === 'signed out') await expect(notice).toBeFocused()
    expect(await events(request)).toEqual([])
  })
}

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
    refuse ? route.fulfill({ status: 409, json: { detail: 'No' } }) : route.continue(),
  )

  await undo(page).click()

  await expect(message(page)).toHaveText(
    "Couldn't undo it all. Chew is still logged for Enzo.",
  )
  expect(await events(request)).toMatchObject([{ id: stuck.id }])
  await expect(rows(page, 'Next 30 days')).toContainText('Takumi, in 4 days')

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
  const { day, takumi } = await seedPair(request)
  await addItem(request, {
    dog_id: takumi.id,
    kind: 'med',
    name: 'Tablet',
    initial_next_due: shift(day, 9),
    repeat_every: 1,
    repeat_unit: 'month',
  })
  await page.goto('/')
  await markButton(page).first().click()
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
  await expect(markButton(page).first()).not.toHaveAttribute('aria-disabled', 'true')
})

test('an Undo met by a server error does not say it is still logged', async ({ page, request }) => {
  await seedPair(request)
  await page.goto('/')
  await markButton(page).click()
  await expect(undo(page)).toBeVisible()
  await page.route('**/api/care-events/*', (route) => route.fulfill({ status: 502, json: {} }))

  await undo(page).click()

  await expect(message(page)).toHaveText(
    "Couldn't confirm the undo. Chew may still be logged for Takumi and Enzo.",
  )
})

// The message has the date the server holds, which need not be the one that was sent.
test('gives each dog its own next date when the server does', async ({ page, request }) => {
  const { day, first } = await seedPair(request)
  const next = await suggested(request)
  await page.route('**/api/care-items', async (route) => {
    const response = await route.fetch()
    const all: CareItem[] = await response.json()
    const held = all.map((item) =>
      item.id === first.id ? { ...item, next_due: shift(day, 4) } : item,
    )
    await route.fulfill({ response, json: held })
  })
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText(
    `Chew logged for both dogs. Next due ${shortDay(shift(day, 4))} for Takumi, ` +
      `${shortDay(next)} for Enzo.`,
  )
})

/** Logs a dose for each dog, dated today, as the other person would. */
async function partnerLogs(request: APIRequestContext, ids: number[], nextDue: string) {
  const day = await today(request)
  for (const id of ids) {
    await addEvent(request, { care_item_id: id, given_on: day, next_due_as_printed: nextDue })
  }
}

for (const [unit, days] of [
  ['day', 1],
  ['week', 7],
] as const) {
  test(`a med given today, repeating every ${unit}, has no Mark given`, async ({
    page,
    request,
  }) => {
    const { day, takumi, enzo, first, second } = await seedPair(request, {
      repeat_every: 1,
      repeat_unit: unit,
    })
    await page.goto('/')
    await expect(markButton(page)).toBeVisible()
    await partnerLogs(request, [first.id, second.id], shift(day, days))

    await page.reload()

    await expect(rows(page, 'Next 30 days')).toHaveCount(1)
    await expect(rows(page, 'Next 30 days')).toContainText('Given today')
    await expect(rows(page, 'Next 30 days').locator('.status-mark.current')).toHaveCount(1)
    await expect(markButton(page)).toHaveCount(0)
    // A second dose is still possible, one dog at a time and on purpose.
    await expect(logLinks(page)).toHaveCount(2)
    await expect(logLinks(page).first()).toHaveAttribute(
      'href',
      `/add?type=med&dog=${takumi.id}&item=${first.id}`,
    )
    await expect(logLinks(page).last()).toHaveAttribute(
      'href',
      `/add?type=med&dog=${enzo.id}&item=${second.id}`,
    )
    expect(await events(request)).toHaveLength(2)
  })
}

test('a dog given today gets a row apart from one who was not', async ({ page, request }) => {
  const { day, first, second } = await seedPair(request, { repeat_every: 1, repeat_unit: 'day' })
  await partnerLogs(request, [first.id], shift(day, 4))
  await page.goto('/')

  await expect(rows(page, 'Next 30 days')).toHaveCount(2)
  await expect(rows(page, 'Next 30 days').filter({ hasText: 'Takumi' })).toContainText('Given today')
  await markButton(page).click()

  await expect(message(page)).toContainText('Chew logged for Enzo.')
  expect((await events(request)).map((event) => event.care_item_id).sort()).toEqual(
    [first.id, second.id].sort(),
  )
})

// The due date is already the one a dose today would give, so it does not move.
test('a stale screen logs nothing for a dose given since, though the date stayed', async ({
  page,
  request,
}) => {
  const { day, first, second } = await seedPair(request, {
    repeat_every: 1,
    repeat_unit: 'day',
    initial_next_due: shift(await today(request), 1),
  })
  await partnerLogs(request, [first.id, second.id], shift(day, 1))
  // As it was before those were logged: the same entry, due the same day.
  const stale = await answer(request)
  stale.upcoming[0].items.forEach((item) => (item.given_today = false))
  await page.route('**/api/today', (route) => route.fulfill({ json: stale }), { times: 1 })
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText('This has already been updated. Nothing was logged.')
  await expect(rows(page, 'Next 30 days')).toContainText('Given today')
  expect(await events(request)).toHaveLength(2)
})

/** The save reaches the server, and its answer never comes back. */
async function loseAnswers(page: Page, itemId?: number) {
  await page.route('**/api/care-events', async (route) => {
    const id = route.request().postDataJSON()?.care_item_id
    if (id === undefined || (itemId !== undefined && id !== itemId)) return route.continue()
    await route.fetch()
    await route.abort()
  })
}

test('a save whose answer is lost is found, not logged again, and can be undone', async ({
  page,
  request,
}) => {
  await seedPair(request, { repeat_every: 1, repeat_unit: 'day' })
  await loseAnswers(page)
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toContainText('Chew logged for both dogs.')
  await expect(markButton(page)).toHaveCount(0)
  expect(await events(request)).toHaveLength(2)
  await undo(page).click()
  await expect(message(page)).toHaveText('Undone: Chew for both dogs.')
  expect(await events(request)).toEqual([])
})

test('says it could not confirm a save it cannot look up', async ({ page, request }) => {
  const { second } = await seedPair(request)
  await loseAnswers(page, second.id)
  await page.route('**/api/care-events?*', (route) => route.abort())
  await page.goto('/')

  await markButton(page).click()

  await expect(message(page)).toHaveText(
    "Saved for Takumi, but couldn't confirm Enzo. Check the list before trying again.",
  )
  await expect(undo(page)).toBeVisible()
})

test('shots and meds that do not repeat are logged on the Add screen', async ({ page, request }) => {
  const { day, takumi, enzo, first, second } = await seedPair(request, {})
  const shot = await addItem(request, {
    dog_id: takumi.id,
    name: 'DHPP',
    initial_next_due: shift(day, 14),
  })

  await page.goto('/')

  await expect(rows(page, 'Next 30 days')).toHaveCount(2)
  await expect(markButton(page)).toHaveCount(0)
  const links = await logLinks(page).all()
  expect(await Promise.all(links.map((link) => link.getAttribute('href')))).toEqual([
    `/add?type=med&dog=${takumi.id}&item=${first.id}`,
    `/add?type=med&dog=${enzo.id}&item=${second.id}`,
  ])
  // What is for one dog and isn't due yet has no button: the row itself is the link.
  const row = rows(page, 'Next 30 days').last().getByRole('link')
  await expect(row).toHaveText(/ DHPP Takumi, no record yet, in 14 days\. Log it$/)
  await expect(row).toHaveAttribute('href', `/add?type=shot&dog=${takumi.id}&item=${shot.id}`)
  await expect(links[0]).toContainText('Log it for Takumi')
  await expect(links[1]).toContainText('Log it for Enzo')

  await links[1].click()
  await expect(page.getByRole('button', { name: 'Med', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Enzo', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Medicine').locator('option:checked')).toHaveText('Chew')
  await page.goBack()
  await row.click()
  await expect(page.getByRole('button', { name: 'Takumi', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Vaccine').locator('option:checked')).toHaveText('DHPP')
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
  await expect(heading(page)).toHaveText('One vaccine needs a due date')
})

const addDue = (page: Page) => page.getByRole('link', { name: /^Add due date/ })

test('a due date that comes later goes on the shot that was given', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, { dog_id: dog.id, name: 'Rabies', is_rabies: true })
  const event = await addEvent(request, { care_item_id: item.id, given_on: shift(day, -10) })
  await page.goto('/')

  // It leads, and logging another is still there.
  await expect(rows(page, 'Needs a due date').getByRole('link')).toHaveText([/^Add due date/, /^Log it/])
  await expect(page.getByText(/finished/i)).toHaveCount(0)
  await addDue(page).click()

  await expect(page).toHaveURL(`/events/${event.id}`)
  const due = page.getByLabel('Next due', { exact: true })
  await expect(due).toBeFocused()
  await expect(due).toBeInViewport()
  await due.fill(shift(day, 355))
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page).toHaveURL(`/dogs/${dog.id}`)

  expect(await events(request)).toMatchObject([
    { id: event.id, given_on: shift(day, -10), next_due_as_printed: shift(day, 355) },
  ])
  await page.goto('/')
  await expect(heading(page)).toHaveText(/^Nothing due until /)
})

test('a due date for what was never given goes on the item', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, { dog_id: dog.id, name: 'Rabies' })
  await page.goto('/')

  await addDue(page).click()

  await expect(page).toHaveURL(`/settings/items/${item.id}`)
  const due = page.getByLabel('Next due', { exact: true })
  await expect(due).toBeFocused()
  await due.fill(shift(day, 9))
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(message(page)).toHaveText('Saved Rabies')
  expect(await dues(request)).toEqual([shift(day, 9)])
  expect(await events(request)).toEqual([])
})

test('each dog in a row gets its own way to a due date', async ({ page, request }) => {
  const { day, first, second } = await seedPair(request, {
    initial_next_due: null,
    repeat_every: 1,
    repeat_unit: 'month',
  })
  const event = await addEvent(request, { care_item_id: second.id, given_on: shift(day, -10) })
  await page.goto('/')

  await expect(rows(page, 'Needs a due date')).toHaveCount(1)
  await expect(addDue(page)).toHaveText(['Add due date for Takumi Chew', 'Add due date for Enzo Chew'])
  await expect(addDue(page).first()).toHaveAttribute('href', `/settings/items/${first.id}`)
  await expect(addDue(page).last()).toHaveAttribute('href', `/events/${event.id}`)
  // It repeats, so it can still be marked given, and is never called finished.
  await expect(markButton(page)).toHaveCount(1)
  await expect(page.getByText(/finished/i)).toHaveCount(0)
})

test('a finished med can be stopped, and no longer holds up the headline', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const med = { dog_id: dog.id, kind: 'med' } as const
  const pills = await addItem(request, { ...med, name: 'Antibiotic' })
  await addEvent(request, { care_item_id: pills.id, given_on: shift(day, -10) })
  // Never given, so it can't be finished.
  await addItem(request, { ...med, name: 'Ear drops', initial_next_due: null })
  await page.goto('/')

  const finished = page.getByRole('link', { name: /^Finished\?/ })
  await expect(finished).toHaveCount(1)
  await expect(rows(page, 'Needs a due date').filter({ hasText: 'Antibiotic' })).toContainText('Finished?')
  await finished.click()
  await expect(page).toHaveURL(`/settings/items/${pills.id}`)
  await page.getByRole('button', { name: 'Stop tracking' }).click()
  await expect(message(page)).toHaveText('Stopped tracking Antibiotic')

  await page.goto('/')
  await expect(rows(page, 'Needs a due date')).toHaveCount(1)
  await expect(rows(page, 'Needs a due date')).toContainText('Ear drops')
})

test('with nothing due in 30 days, the headline says what comes next', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)

  await page.goto('/')
  await expect(heading(page)).toHaveText('Nothing to track yet')

  const later = shift(day, 400)
  await addItem(request, { dog_id: dog.id, name: 'Rabies', initial_next_due: later })
  await page.reload()

  const written = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(later))
  await expect(heading(page)).toHaveText(`Nothing due until ${written}`)
  await expect(page.getByText("Then it's Rabies for Takumi.")).toBeVisible()
  await expect(page.getByRole('img', { name: /^Due dates/ })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Next 30 days' })).toHaveCount(0)
  await expectAccessible(page)
})

test('the ruler has a dot for each dog on each day', async ({ page, request }) => {
  const { day, takumi, enzo } = await seedPair(request)
  const momo = await addDog(request, { name: 'Momo' })
  await addItem(request, { dog_id: takumi.id, name: 'Rabies', initial_next_due: day })
  // Two things for one dog on one day are one dot, and the list has both.
  for (const name of ['DHPP', 'Lepto']) {
    await addItem(request, { dog_id: enzo.id, name, initial_next_due: shift(day, 30) })
  }
  await addItem(request, { dog_id: momo.id, name: 'Rabies', initial_next_due: shift(day, 30) })
  await addItem(request, { dog_id: momo.id, name: 'Later', initial_next_due: shift(day, 31) })
  await page.goto('/')

  const written = (date: string) =>
    new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(date))
  const ruler = page.getByRole('img', { name: /^Due dates across the next 30 days: / })
  await expect(ruler).toHaveAccessibleName(new RegExp(`: ${written(day)}`))
  const dots = ruler.locator('circle')
  const dogs = await dots.evaluateAll((all) => all.map((dot) => dot.getAttribute('data-dog')))
  expect(dogs).toEqual(['Takumi', 'Takumi', 'Enzo', 'Enzo', 'Momo'])
  // In order, clear of each other, and inside the ruler.
  const box = (await ruler.boundingBox())!
  const places = await dots.evaluateAll((all) =>
    all.map((dot) => [dot.getBoundingClientRect().left, dot.getBoundingClientRect().right]),
  )
  places.reduce((before, [left, right]) => {
    expect(left).toBeGreaterThanOrEqual(before)
    return right
  }, box.x)
  expect(places.at(-1)![1]).toBeLessThanOrEqual(box.x + box.width)
  // What is due today has its button.
  await expect(heading(page)).toHaveText("Takumi's Rabies is due today")
  await expect(rows(page, 'Next 30 days').first().getByRole('link', { name: /^Log it/ })).toBeVisible()
  await expect(rows(page, 'Next 30 days')).toHaveCount(5)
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

  const given = await addItem(request, {
    dog_id: takumi.id,
    kind: 'med',
    name: 'Drops',
    repeat_every: 1,
    repeat_unit: 'day',
  })
  await partnerLogs(request, [given.id], shift(day, 1))

  await page.goto('/')
  await expect(page.getByText('Given today')).toBeVisible()
  await expect(markButton(page)).toHaveCount(2)
  await expect(logLinks(page)).toHaveCount(3)
  // The rows that are links themselves.
  await expect(page.getByRole('link', { name: /\. Log it$/ })).toHaveCount(2)
  await expectAccessible(page)

  await markButton(page).first().click()
  await expect(undo(page)).toBeVisible()
  await expectAccessible(page)
})

test('a dose the other person logs in the same moment is not doubled', async ({ page, request }) => {
  const { day, second } = await seedPair(request)
  let done = false
  await page.route('**/api/care-events', async (route) => {
    const isSecond = route.request().postDataJSON()?.care_item_id === second.id
    if (isSecond && !done) {
      done = true
      await addEvent(request, { care_item_id: second.id, given_on: day })
    }
    await route.continue()
  })
  await page.goto('/')
  await markButton(page).click()

  await expect(message(page)).toContainText('Saved for Takumi. It was already logged for Enzo.')
  expect(await events(request)).toHaveLength(2)
  // Undo takes back only this phone's own.
  await undo(page).click()
  await expect(message(page)).toContainText('Undone: Chew for Takumi.')
  expect(await events(request)).toMatchObject([{ care_item_id: second.id }])
})

test('a dose given today can still be undone from Today later on', async ({ page, request }) => {
  const { day, first, second } = await seedPair(request, { repeat_every: 1, repeat_unit: 'day' })
  await partnerLogs(request, [first.id, second.id], shift(day, 1))
  await page.goto('/')
  await page.getByRole('link', { name: 'Undo or change for Enzo' }).click()
  await page.getByRole('button', { name: 'Delete record', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()

  await expect.poll(async () => (await events(request)).map((each) => each.care_item_id)).toEqual([first.id])
  await page.goto('/')
  await expect(markButton(page)).toBeVisible()
})
