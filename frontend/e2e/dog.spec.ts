import type { APIRequestContext, Locator, Page } from '@playwright/test'

import { longDay, nearDay, shortDay, timeLeft } from '../src/dates.ts'
import type { CareEvent, Visit, Weight } from '../src/types.ts'
import {
  addDocument,
  addDog,
  addEvent,
  addItem,
  addVisit,
  expect,
  expectAccessible,
  list,
  origin,
  remove,
  replace,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

test.beforeEach(({ request }) => reset(request))

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const message = (page: Page) => page.getByRole('status')
const problem = (page: Page) => page.locator('[data-problem]')
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true })
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const rows = (page: Page, name: string) => section(page, name).getByRole('listitem')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Delete this record?' })

const events = (request: APIRequestContext) => list<CareEvent>(request, '/care-events')

/** Adds a visit or weight the way the other person's phone might. */
async function add<T>(request: APIRequestContext, path: string, data: unknown): Promise<T> {
  const response = await request.post(`/api${path}`, { data, headers: { Origin: origin } })
  expect(response.ok()).toBe(true)
  return (await response.json()) as T
}

/** What a PUT of the event replaces. */
function eventBody(event: CareEvent) {
  const { id: _, care_item_id: _item, document: _document, created_by: _by, created_at: _at, ...body } = event
  return body
}

/** Takumi with a shot given twice today: due in 100 days by one record, in 200 by the other. */
async function seedTwice(request: APIRequestContext) {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, { dog_id: dog.id, name: 'Rabies', is_rabies: true })
  const event = { care_item_id: item.id, given_on: day }
  const early = await addEvent(request, { ...event, next_due_as_printed: shift(day, 100) })
  const late = await addEvent(request, { ...event, next_due_as_printed: shift(day, 200), clinic: 'Elm Street' })
  return { day, dog, item, early, late }
}

/** As when the person comes back to the app. */
const comeBack = async (page: Page, path: string) => {
  const loaded = page.waitForResponse(`**/api${path}`)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await loaded
}

async function confirmDelete(page: Page) {
  await button(page, 'Delete record').click()
  await button(dialog(page), 'Delete').click()
}

test('the header says who the dog is, and switches between dogs', async ({ page, request }) => {
  const day = await today(request)
  const takumi = await addDog(request, {
    sex: 'female',
    breed: 'Shiba Inu',
    birth_date: shift(day, -550),
    birth_date_is_estimate: true,
  })
  const enzo = await addDog(request, { name: 'Enzo', breed: 'Mutt' })

  await page.goto('/')
  await page.getByRole('link', { name: 'Dogs' }).click()
  await expect(page).toHaveURL(`/dogs/${takumi.id}`)
  await expect(heading(page)).toHaveText('Takumi')
  await expect(heading(page)).toBeFocused()
  await expect(page.getByText('Shiba Inu, female, about 1.5 years old')).toBeVisible()

  // The names keep their places, and the one that is shown is the heading.
  const names = page.getByRole('navigation', { name: 'Choose a dog' })
  await expect(names).toHaveText('TakumiEnzo')
  await expect(names.getByRole('link')).toHaveCount(1)
  await names.getByRole('link', { name: 'Switch to Enzo' }).click()
  await expect(page).toHaveURL(`/dogs/${enzo.id}`)
  await expect(heading(page)).toHaveText('Enzo')
  await expect(heading(page)).toBeFocused()
  await expect(names).toHaveText('TakumiEnzo')
  await expect(names.getByRole('link')).toHaveAccessibleName('Switch to Takumi')
  await expect(page.getByText('Mutt, male', { exact: true })).toBeVisible()

  // The redirect leaves no step of its own to go back to.
  await page.goBack()
  await expect(heading(page)).toHaveText('Takumi')
  await page.goBack()
  await expect(page).toHaveURL('/')

  await page.goto(`/dogs/${enzo.id}`)
  await expect(heading(page)).toHaveText('Enzo')
  await page.getByRole('link', { name: 'Add a record' }).click()
  await expect(button(page, 'Enzo')).toHaveAttribute('aria-pressed', 'true')
  // Closing it comes back here. From anywhere else it is for the first dog, as before.
  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page).toHaveURL(`/dogs/${enzo.id}`)
  await page.getByRole('link', { name: 'Today' }).click()
  await page.getByRole('link', { name: 'Add a record' }).click()
  await expect(page).toHaveURL('/add')
})

test('three dogs are all in the header, also with large text', async ({ page, request }) => {
  await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  await addDog(request, { name: 'Momo' })
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(`/dogs/${enzo.id}`)
  const names = page.getByRole('navigation', { name: 'Choose a dog' })
  await expect(names).toHaveText('TakumiEnzoMomo')
  await expect(names.getByRole('link')).toHaveCount(2)
  for (const size of ['100%', '200%']) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), size)
    for (const link of await names.getByRole('link').all()) {
      expect(await link.evaluate((it) => parseFloat(getComputedStyle(it).fontSize))).toBeGreaterThanOrEqual(24)
    }
  }
})

test('one dog has nothing to switch to', async ({ page, request }) => {
  const dog = await addDog(request)
  await page.goto('/dogs')
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  await expect(section(page, 'History')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Choose a dog' })).toHaveCount(0)
})

test('every status appears with its words', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const shot = (name: string, initial_next_due: string | null) =>
    addItem(request, { dog_id: dog.id, name, initial_next_due })
  await shot('Lyme', shift(day, 9))
  // Overdue, so it comes first even though it was added later.
  await shot('Bordetella', shift(day, -6))
  await shot('DHPP', shift(day, 60))
  await shot('Lepto', null)
  const rabies = await shot('Rabies', null)
  await addEvent(request, { care_item_id: rabies.id, given_on: day, next_due_as_printed: shift(day, 400) })
  const tick = await shot('Tick', null)
  await addEvent(request, { care_item_id: tick.id, given_on: day, next_due_as_printed: shift(day, 45) })
  const med = { dog_id: dog.id, kind: 'med' as const }
  await addItem(request, { ...med, name: 'Chew', repeat_every: 3, repeat_unit: 'month', initial_next_due: day })
  await addItem(request, { ...med, name: 'Pill', initial_next_due: shift(day, 60) })
  await addItem(request, { ...med, name: 'Drops', active: false })

  await page.goto(`/dogs/${dog.id}`)

  await expect(rows(page, 'Vaccines')).toHaveText([
    // Never given, so it can't have expired.
    `Bordetella No record, was due ${shortDay(shift(day, -6))}. Log it`,
    'Lepto Date needed. Add it',
    // Then by date, not by when they were added.
    `Lyme No record, due ${shortDay(shift(day, 9))}. Log it`,
    `Tick 45 days left Until ${longDay(shift(day, 45))}. Log it`,
    `DHPP No record, due ${nearDay(shift(day, 60), day)}. Log it`,
    `Rabies 13 months left Until ${longDay(shift(day, 400))}. Log it`,
  ])
  await expect(rows(page, 'Meds')).toHaveText([
    'Chew Every 3 months, due todayMark given Chew for Takumi',
    `Pill Next ${nearDay(shift(day, 60), day)}`,
  ])
  await expect(section(page, 'Vaccines')).toContainText('2 of 6 current')
  await expect(section(page, 'Vaccines').locator('li svg.status-mark')).toHaveCount(4)
  // The other two have a bar, with a year or more as a full one.
  const lines = section(page, 'Vaccines').locator('.time-left')
  await expect(lines).toHaveCount(6)
  await expect(lines.locator('span')).toHaveCount(2)
  const share = (index: number) =>
    lines.nth(index).evaluate((line) => line.firstElementChild!.clientWidth / line.clientWidth)
  expect(await share(3)).toBeCloseTo(45 / 365, 1)
  expect(await share(5)).toBe(1)
})

test('a vaccine that was given expires, and its row opens the form to log it', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  await addDog(request, { name: 'Enzo' })
  const item = await addItem(request, { dog_id: dog.id, name: 'Bordetella' })
  await addEvent(request, {
    care_item_id: item.id,
    given_on: shift(day, -371),
    next_due_as_printed: shift(day, -6),
  })
  await page.goto(`/dogs/${dog.id}`)

  const row = rows(page, 'Vaccines').getByRole('link')
  await expect(row.locator('.time-left span')).toHaveCount(0)
  await expect(row).toHaveText(`Bordetella Expired ${shortDay(shift(day, -6))}. Log it`)
  await row.click()
  await expect(page).toHaveURL(`/add?type=shot&dog=${dog.id}&item=${item.id}`)
  await expect(field(page, 'Vaccine').locator('option:checked')).toHaveText('Bordetella')
})

test('"Date needed" leads to where the date goes', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const given = await addItem(request, { dog_id: dog.id, name: 'Rabies' })
  const event = await addEvent(request, { care_item_id: given.id, given_on: shift(day, -10) })
  const never = await addItem(request, { dog_id: dog.id, name: 'Lepto' })

  for (const [name, path] of [['Rabies', `/events/${event.id}`], ['Lepto', `/settings/items/${never.id}`]]) {
    await page.goto(`/dogs/${dog.id}`)
    const link = page.getByRole('link', { name: new RegExp(`^${name} Date needed`) })
    await expect(link).toContainText('Date needed')
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await link.click()
    await expect(page).toHaveURL(path)
    await expect(field(page, 'Next due')).toBeFocused()
  }
})

test('statuses go by the date on the server, not on the phone', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  await addItem(request, { dog_id: dog.id, name: 'Lyme', initial_next_due: shift(day, 9) })
  await page.clock.setFixedTime(new Date(`${shift(day, 20)}T12:00:00Z`))
  await page.goto(`/dogs/${dog.id}`)
  await expect(rows(page, 'Vaccines')).toHaveText([`Lyme No record, due ${shortDay(shift(day, 9))}. Log it`])
})

test('two events for one item on one day are both kept, until one is deleted', async ({ page, request }) => {
  const { day, dog, early, late } = await seedTwice(request)
  const { email } = (await (await request.get('/api/me')).json()) as { email: string }
  const by = `Added by ${email.split('@')[0]}`
  const written = shortDay(day)

  await page.goto(`/dogs/${dog.id}`)
  await expect(rows(page, 'Vaccines')).toHaveText([`Rabies ${timeLeft(shift(day, 100), day)} Until ${longDay(shift(day, 100))}. Log it`])
  await expect(section(page, 'History').getByRole('heading', { level: 3 })).toHaveText([written])
  // Only one of them has a clinic. Who added them is the same, so that is said once.
  await expect(rows(page, 'History')).toHaveText(['RabiesElm Street', 'Rabies'])
  await expect(section(page, 'History').getByText(by)).toHaveCount(1)

  await section(page, 'History').locator(`a[href="/events/${early.id}"]`).click()
  await expect(heading(page)).toHaveText('Edit Rabies for Takumi')
  await expect(field(page, 'Next due')).toHaveValue(shift(day, 100))
  await button(page, 'Delete record').click()
  await expect(dialog(page)).toContainText('Rabies for Takumi')
  await expect(dialog(page)).toContainText(longDay(day))
  await expect(dialog(page)).toContainText(
    'The due date will be worked out again from the records that are left.',
  )
  await button(dialog(page), 'Delete').click()

  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  await expect(message(page)).toHaveText('Deleted Rabies for Takumi')
  await expect(rows(page, 'History')).toHaveCount(1)
  await expect(rows(page, 'Vaccines')).toHaveText([`Rabies ${timeLeft(shift(day, 200), day)} Until ${longDay(shift(day, 200))}. Log it`])
  expect(await events(request)).toMatchObject([{ id: late.id }])
})

test('history has every event and visit, newest day first, also of what is no longer tracked', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const other = await addDog(request, { name: 'Enzo' })
  const stopped = await addItem(request, { dog_id: dog.id, name: 'Lyme', active: false })
  const med = await addItem(request, { dog_id: dog.id, name: 'Chew', kind: 'med' })
  const others = await addItem(request, { dog_id: other.id, name: 'DHPP' })
  await addEvent(request, { care_item_id: stopped.id, given_on: shift(day, -400) })
  await addEvent(request, { care_item_id: med.id, given_on: shift(day, -3) })
  await addEvent(request, { care_item_id: others.id, given_on: day })
  await add(request, '/visits', { dog_id: dog.id, visited_on: day, reason: 'Checkup', clinic: 'Elm Street' })
  await add(request, '/visits', { dog_id: dog.id, visited_on: shift(day, -3) })
  await add(request, '/visits', { dog_id: other.id, visited_on: day })

  await page.goto(`/dogs/${dog.id}`)

  await expect(section(page, 'History').getByRole('heading', { level: 3 })).toHaveText([
    ...[day, shift(day, -3)].map((each) =>
      each.slice(0, 4) === day.slice(0, 4) ? shortDay(each) : longDay(each),
    ),
    longDay(shift(day, -400)),
  ])
  await expect(rows(page, 'History')).toHaveText([
    'Checkup',
    'Visit',
    'Chew',
    'Lyme',
  ])
  await expect(page.locator('.history-day > div > p')).toHaveText([
    'Elm Street',
    // The app doesn't know who added a visit.
    /^Med added by \w+$/,
    /^Added by \w+$/,
  ])
  await expect(section(page, 'Vaccines')).toContainText('No vaccines yet')
  expect((await rows(page, 'History').first().boundingBox())!.height).toBeLessThan(70)
})

test("editing an event's due date updates the status, and keeps the rest", async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, { dog_id: dog.id, name: 'Rabies', is_rabies: true })
  const event = await addEvent(request, {
    care_item_id: item.id,
    given_on: shift(day, -10),
    next_due_as_printed: shift(day, 100),
    product: 'Brand',
    lot_number: 'L-1',
    tag_number: 'T-1',
    duration_label: '1 year',
    clinic: 'Elm Street',
    notes: 'Left leg',
  })
  await page.goto(`/dogs/${dog.id}`)
  await rows(page, 'History').getByRole('link').click()
  await field(page, 'Next due').fill(shift(day, 5))
  await button(page, 'Save').click()

  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  await expect(rows(page, 'Vaccines')).toHaveText([`Rabies 5 days left Until ${longDay(shift(day, 5))}. Log it`])
  expect(await events(request)).toEqual([{ ...event, next_due_as_printed: shift(day, 5) }])
})

test('visits and weights can be changed and deleted', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const visit = await add<Visit>(request, '/visits', { dog_id: dog.id, visited_on: day, reason: 'Checkup' })
  const weight = await add<Weight>(request, '/weights', { dog_id: dog.id, weighed_on: day, weight_lb: 18.2 })

  await page.goto(`/dogs/${dog.id}`)
  await rows(page, 'History').getByRole('link').click()
  await expect(heading(page)).toHaveText('Edit visit for Takumi')
  await field(page, 'Clinic').fill('Elm Street')
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Visit saved for Takumi')
  expect(await list(request, '/visits')).toEqual([{ ...visit, clinic: 'Elm Street' }])
  await page.goto(`/visits/${visit.id}`)
  await button(page, 'Delete record').click()
  await expect(dialog(page)).toContainText(`Visit for Takumi, ${longDay(day)}`)
  await expect(dialog(page)).not.toContainText('due date')
  await button(dialog(page), 'Delete').click()
  await expect(message(page)).toHaveText('Deleted visit for Takumi')
  expect(await list(request, '/visits')).toEqual([])

  await page.getByText('All weights').click()
  await section(page, 'Weight').getByRole('link').click()
  await expect(heading(page)).toHaveText('Edit weight for Takumi')
  await field(page, 'Weight in pounds').fill('18.6')
  await button(page, 'Save').click()
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  expect(await list(request, '/weights')).toEqual([{ ...weight, weight_lb: 18.6 }])
  await expect(section(page, 'Weight')).toContainText('18.6 lb')
  await page.goto(`/weights/${weight.id}`)
  await confirmDelete(page)
  await expect(section(page, 'Weight')).toContainText('No weights yet')
})

test('a change made after the profile loaded shows in the form, and is not overwritten', async ({ page, request }) => {
  const { day, dog, late } = await seedTwice(request)
  await page.goto(`/dogs/${dog.id}`)
  await expect(rows(page, 'History')).toHaveCount(2)
  await replace(request, `/care-events/${late.id}`, { ...eventBody(late), tag_number: 'T-9' })

  await section(page, 'History').locator(`a[href="/events/${late.id}"]`).click()
  await expect(field(page, 'Tag number')).toHaveValue('T-9')
  await field(page, 'Clinic').fill('Oak Street')
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect((await events(request)).find(({ id }) => id === late.id)).toMatchObject({
    tag_number: 'T-9',
    clinic: 'Oak Street',
    given_on: day,
  })
})

test('coming back to the app keeps what was typed, and takes over what the other person changed', async ({ page, request }) => {
  const { day, late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  await replace(request, `/care-events/${late.id}`, {
    ...eventBody(late),
    given_on: shift(day, -1),
    clinic: 'Pine Street',
    tag_number: 'T-9',
  })
  await comeBack(page, `/care-events/${late.id}`)

  await expect(field(page, 'Tag number')).toHaveValue('T-9')
  await expect(field(page, 'Given')).toHaveValue(shift(day, -1))
  await expect(field(page, 'Clinic')).toHaveValue('Oak Street')
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect((await events(request)).find(({ id }) => id === late.id)).toMatchObject({
    given_on: shift(day, -1),
    tag_number: 'T-9',
    clinic: 'Oak Street',
  })
})

test('signing in again keeps what was typed, and not what was only shown', async ({ page, request }) => {
  const { late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  await page.route('**/api/care-events/*', (route) => route.fulfill({ status: 401, json: {} }))
  await button(page, 'Save').click()
  await expect(button(page, 'Sign in again')).toBeVisible()
  await replace(request, `/care-events/${late.id}`, { ...eventBody(late), tag_number: 'T-9' })
  await page.unroute('**/api/care-events/*')
  await button(page, 'Sign in again').click()

  await expect(message(page)).toHaveText('We kept what you typed')
  await expect(page).toHaveURL(`/events/${late.id}`)
  await expect(field(page, 'Clinic')).toHaveValue('Oak Street')
  await expect(field(page, 'Tag number')).toHaveValue('T-9')
})

test('Cancel deletes nothing, and keeps what was typed', async ({ page, request }) => {
  const { late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  await button(page, 'Delete record').click()
  await button(dialog(page), 'Cancel').click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page, 'Delete record')).toBeFocused()
  await expect(field(page, 'Clinic')).toHaveValue('Oak Street')
  expect(await events(request)).toHaveLength(2)
})

test('a delete question ends with Cancel, which has focus, and starts in view', async ({ page, request }) => {
  const { dog, late } = await seedTwice(request)
  const file = await addDocument(request, dog.id)
  const visit = await addVisit(request, { dog_id: dog.id, visited_on: late.given_on, document_id: file.id })
  for (const [path, title, buttons] of [
    [`/events/${late.id}`, 'Delete this record?', ['Delete', 'Cancel']],
    [`/visits/${visit.id}`, 'Delete its paperwork too?', ['Delete both', 'Keep the paperwork', 'Cancel']],
  ] as const) {
    for (const [width, height, size] of [[390, 844, 100], [320, 568, 200]]) {
      await page.setViewportSize({ width, height })
      await page.goto(path)
      await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}%`), size)
      await button(page, 'Delete record').click()
      const question = page.getByRole('dialog', { name: title })
      await expect(question.getByRole('button')).toHaveText([...buttons])
      await expect(button(question, 'Cancel')).toBeFocused()
      await expect(question.getByRole('heading')).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
      await expect(question).toHaveCount(0)
      await expect(button(page, 'Delete record')).toBeFocused()
    }
  }
})

test('a record that is gone says so, with a way back', async ({ page, request }) => {
  const { dog, late } = await seedTwice(request)
  await remove(request, `/care-events/${late.id}`)
  for (const path of [`/events/${late.id}`, '/visits/999', '/weights/999', '/events/nonsense']) {
    await page.goto(path)
    await expect(heading(page)).toHaveText('That record no longer exists')
    await expect(page.locator('form')).toHaveCount(0)
  }
  await page.getByRole('link', { name: 'See the dogs' }).click()
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
})

test('a dog that is gone and an unknown address say so, with a way back', async ({ page, request }) => {
  const dog = await addDog(request)
  for (const path of ['/dogs/999', '/dogs/nonsense']) {
    await page.goto(path)
    await expect(heading(page)).toHaveText('That dog no longer exists')
    await expect(page.getByRole('alert')).toHaveCount(0)
  }
  await page.getByRole('link', { name: 'See the dogs' }).click()
  await expect(page).toHaveURL(`/dogs/${dog.id}`)

  await page.goto('/nothing/here')
  await expect(heading(page)).toHaveText('Page not found')
  await page.getByRole('link', { name: 'Go to Today' }).click()
  await expect(page).toHaveURL('/')
})

test('a record the other person already deleted counts as deleted', async ({ page, request }) => {
  const { dog, late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
  await remove(request, `/care-events/${late.id}`)
  await confirmDelete(page)
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  await expect(message(page)).toHaveText('Deleted Rabies for Takumi')
})

test('a delete whose answer is lost is looked up', async ({ page, request }) => {
  const { dog, late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await page.route(`**/api/care-events/${late.id}`, async (route) => {
    if (route.request().method() !== 'DELETE') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await confirmDelete(page)
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  await expect(message(page)).toHaveText('Deleted Rabies for Takumi')
  await expect(rows(page, 'History')).toHaveCount(1)
})

test('a delete that cannot be confirmed claims nothing', async ({ page, request }) => {
  const { dog, late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  const path = `**/api/care-events/${late.id}`

  await page.route(path, (route) =>
    route.request().method() === 'DELETE' ? route.fulfill({ status: 502 }) : route.continue(),
  )
  await confirmDelete(page)
  await expect(problem(page)).toHaveText(
    "Couldn't confirm it was deleted, and it is still here so far. Try again.",
  )
  await expect(problem(page)).toBeFocused()
  await expect(field(page, 'Clinic')).toHaveValue('Oak Street')

  await page.unroute(path)
  await page.route(path, (route) => route.abort())
  await confirmDelete(page)
  await expect(problem(page)).toHaveText(
    "Couldn't confirm it was deleted. Try again when you are back online.",
  )

  await page.unroute(path)
  await confirmDelete(page)
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
  expect(await events(request)).toHaveLength(1)
})

test('leaving during a delete still says how it went', async ({ page, request }) => {
  const { dog, early, late } = await seedTwice(request)
  const outcomes = [
    [early, 'fail', "Couldn't confirm Rabies for Takumi was deleted", 2],
    [late, 'pass', 'Deleted Rabies for Takumi', 1],
  ] as const
  for (const [event, how, text, left] of outcomes) {
    let release!: () => void
    const released = new Promise<void>((resolve) => (release = resolve))
    const path = `**/api/care-events/${event.id}`
    await page.goto(`/events/${event.id}`)
    await expect(field(page, 'Given')).toBeVisible()
    await page.route(path, async (route) => {
      await released
      await (how === 'fail' ? route.abort() : route.continue())
    })
    const sent = page.waitForRequest((each) => each.method() === 'DELETE')
    await confirmDelete(page)
    await sent
    await page.getByRole('link', { name: 'Back to Takumi' }).click()
    await expect(page).toHaveURL(`/dogs/${dog.id}`)
    await expect(rows(page, 'History')).toHaveCount(2)
    release()
    await expect(message(page)).toHaveText(text)
    // The profile loaded before it was deleted, and catches up.
    await expect(rows(page, 'History')).toHaveCount(left)
    await page.unroute(path)
  }
})

test('saving and deleting wait for each other', async ({ page, request }) => {
  const { late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
  let release!: () => void
  let released = new Promise<void>((resolve) => (release = resolve))
  await page.route(`**/api/care-events/${late.id}`, async (route) => {
    if (route.request().method() === 'GET') return route.continue()
    await released
    await route.fulfill({ status: 409, json: { detail: 'No' } })
  })
  await button(page, 'Save').click()
  await expect(button(page, 'Delete record')).toBeDisabled()
  release()
  await expect(problem(page)).toHaveText('No')

  released = new Promise<void>((resolve) => (release = resolve))
  await confirmDelete(page)
  await expect(button(page, 'Save')).toBeDisabled()
  await expect(field(page, 'Clinic')).toBeDisabled()
  release()
  await expect(button(page, 'Save')).toBeEnabled()
  await expect(problem(page).last()).toHaveText('No')
})

test('the chart has a summary, and All weights lists every value', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const weigh = (days: number, weight_lb: number) =>
    add(request, '/weights', { dog_id: dog.id, weighed_on: shift(day, days), weight_lb })
  await weigh(-30, 18.2)
  await page.goto(`/dogs/${dog.id}`)
  const chart = section(page, 'Weight').getByRole('img')
  // One day makes no line.
  await expect(section(page, 'Weight')).toContainText(`18.2 lb${shortDay(shift(day, -30))}`)
  await expect(chart).toHaveCount(0)

  await weigh(-90, 13.2)
  await weigh(0, 18.6)
  await page.reload()
  await expect(chart).toHaveAccessibleName(
    `Takumi's weight rose from 13.2 pounds on ${longDay(shift(day, -90))} to 18.6 pounds on ${longDay(day)}.`,
  )
  await expect(chart.locator('.chart-line')).toHaveCount(1)
  await expect(chart.locator('.chart-first')).toHaveText('13.2')
  await expect(chart.locator('.chart-small-dot')).toHaveCount(2)
  const then = shift(day, -30)
  const since = then.slice(0, 4) === day.slice(0, 4) ? shortDay(then) : longDay(then)
  await expect(section(page, 'Weight')).toContainText(`Up 0.4 lb since ${since}`)
  await section(page, 'Weight').getByText('All weights').click()
  await expect(rows(page, 'Weight')).toHaveText([
    `18.6 lb${longDay(day)}`,
    `18.2 lb${longDay(then)}`,
    `13.2 lb${longDay(shift(day, -90))}`,
  ])
})

test('a small dot for each weight, up to twelve', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const weigh = (days: number) =>
    add(request, '/weights', { dog_id: dog.id, weighed_on: shift(day, days), weight_lb: 20 + (days % 3) })
  for (let each = 0; each < 12; each++) await weigh(-each * 10)
  await page.goto(`/dogs/${dog.id}`)
  // The latest has the large one.
  await expect(page.locator('.chart-small-dot')).toHaveCount(11)
  await weigh(-200)
  await page.reload()
  await expect(page.locator('.chart-dot')).toHaveCount(1)
  await expect(page.locator('.chart-small-dot')).toHaveCount(0)
})

test('with no weights there is a way to add one for this dog', async ({ page, request }) => {
  await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  await page.goto(`/dogs/${enzo.id}`)
  await section(page, 'Weight').getByRole('link', { name: 'Add weight' }).click()
  await expect(page).toHaveURL(`/add?type=weight&dog=${enzo.id}`)
  await expect(button(page, 'Enzo')).toHaveAttribute('aria-pressed', 'true')
  await expect(field(page, 'Weight in pounds')).toBeVisible()
})

/** A monthly med that Takumi and Enzo share, due in 4 days. */
async function seedShared(request: APIRequestContext) {
  const day = await today(request)
  const takumi = await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  const [mine, other] = await Promise.all(
    [takumi, enzo].map((dog) =>
      addItem(request, {
        dog_id: dog.id,
        kind: 'med',
        name: 'Chew',
        repeat_every: 1,
        repeat_unit: 'month',
        initial_next_due: shift(day, 4),
      }),
    ),
  )
  return { day, takumi, enzo, mine, other }
}

const mark = (page: Page) => section(page, 'Meds').getByRole('button', { name: 'Mark given Chew for Takumi' })

test('Mark given logs a shared med for the dog on the page only, and Undo takes it back', async ({ page, request }) => {
  const { day, takumi, mine } = await seedShared(request)
  await page.goto(`/dogs/${takumi.id}`)
  await expect(rows(page, 'Meds')).toContainText(`Every month, next ${shortDay(shift(day, 4))}`)

  await mark(page).dblclick()

  await expect(message(page)).toContainText('Chew logged for Takumi. Next due')
  await expect(rows(page, 'Meds')).toContainText('Given today')
  await expect(mark(page)).toHaveCount(0)
  await expect(heading(page)).toBeFocused()
  await expect(rows(page, 'History')).toHaveCount(1)
  expect(await events(request)).toMatchObject([{ care_item_id: mine.id, given_on: day }])

  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: Chew for Takumi.')
  await expect(mark(page)).toBeVisible()
  expect(await events(request)).toEqual([])
})

test('a stale page logs nothing when the other person already has', async ({ page, request }) => {
  const { day, takumi, mine } = await seedShared(request)
  await page.goto(`/dogs/${takumi.id}`)
  await expect(mark(page)).toBeVisible()
  await addEvent(request, { care_item_id: mine.id, given_on: day, next_due_as_printed: shift(day, 30) })

  await mark(page).click()

  await expect(message(page)).toHaveText('This has already been updated. Nothing was logged.')
  await expect(rows(page, 'Meds')).toContainText('Given today')
  expect(await events(request)).toHaveLength(1)
})

test('Mark given with a lost answer, an expired session and no connection', async ({ page, context, request }) => {
  const { takumi } = await seedShared(request)
  // The save arrives and its answer doesn't: it is found, not logged again.
  await page.route('**/api/care-events', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await page.goto(`/dogs/${takumi.id}`)
  await mark(page).click()
  await expect(message(page)).toContainText('Chew logged for Takumi.')
  expect(await events(request)).toHaveLength(1)
  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: Chew for Takumi.')

  await page.unroute('**/api/care-events')
  await page.route('**/api/care-events', (route) => route.fulfill({ status: 401, json: {} }))
  await mark(page).click()
  await expect(button(page, 'Sign in again')).toBeVisible()
  expect(await events(request)).toEqual([])
  await page.unroute('**/api/care-events')

  await page.reload()
  await expect(mark(page)).toBeVisible()
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await expect(mark(page)).toHaveAttribute('aria-disabled', 'true')
  await mark(page).dispatchEvent('click')
  await context.setOffline(false)
  await expect(mark(page)).toHaveAttribute('aria-disabled', 'false')
  expect(await events(request)).toEqual([])
})

test('only a med that repeats and is due within 30 days can be marked given', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const med = { dog_id: dog.id, kind: 'med' as const }
  const monthly = { ...med, repeat_every: 1, repeat_unit: 'month' as const }
  await addItem(request, { ...monthly, name: 'Late', initial_next_due: shift(day, -2) })
  await addItem(request, { ...monthly, name: 'Undated' })
  await addItem(request, { ...monthly, name: 'Far', initial_next_due: shift(day, 31) })
  await addItem(request, { ...med, name: 'Once', initial_next_due: shift(day, 3) })
  await page.goto(`/dogs/${dog.id}`)
  await expect(section(page, 'Meds').getByRole('button')).toHaveText([
    'Mark given Late for Takumi',
    'Mark given Undated for Takumi',
  ])
  await expect(rows(page, 'Meds').first()).toContainText('Every month, overdue 2 days')
})

test('a day has one way to its file if all records share it, and otherwise one each', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const rabies = await addItem(request, { dog_id: dog.id, name: 'Rabies' })
  const dhpp = await addItem(request, { dog_id: dog.id, name: 'DHPP' })
  const [first, second] = [await addDocument(request, dog.id, 'a.pdf'), await addDocument(request, dog.id, 'b.pdf')]
  const give = (care_item_id: number, days: number, document_id?: number) =>
    addEvent(request, { care_item_id, given_on: shift(day, days), document_id })
  await give(rabies.id, 0, first.id)
  await give(dhpp.id, 0, first.id)
  await give(rabies.id, -1, first.id)
  await give(dhpp.id, -1, second.id)
  await give(rabies.id, -2, first.id)
  await give(dhpp.id, -2)
  await page.goto(`/dogs/${dog.id}`)

  const links = section(page, 'History').getByRole('link', { name: /^Paperwork/ })
  await expect(links).toHaveCount(4)
  await expect(links.nth(0)).toHaveAccessibleName(`Paperwork from ${shortDay(day)}`)
  await expect(links.nth(1)).toHaveAccessibleName('Paperwork for DHPP')
  await expect(links.nth(2)).toHaveAccessibleName('Paperwork for Rabies')
  await expect(links.nth(1)).toHaveAttribute('href', `/documents/${second.id}`)
  await expect(links.nth(3)).toHaveAccessibleName('Paperwork for Rabies')
})

test('nothing is left out without a word when part of it cannot be loaded', async ({ page, request }) => {
  const { dog } = await seedTwice(request)
  await page.route('**/api/visits*', (route) => route.abort())
  await page.goto(`/dogs/${dog.id}`)
  await expect(page.getByRole('alert')).toHaveText("Can't reach the server. Check your connection.")
  await expect(section(page, 'History')).toHaveCount(0)
  await page.unroute('**/api/visits*')
  await button(page, 'Try again').click()
  await expect(rows(page, 'History')).toHaveCount(2)
  await expect(heading(page)).toBeFocused()
})

test('profiles and edit screens are accessible', async ({ page, request }) => {
  const { day, dog, late } = await seedTwice(request)
  await addItem(request, { dog_id: dog.id, name: 'Lyme', initial_next_due: shift(day, -3) })
  await addItem(request, { dog_id: dog.id, name: 'Chew', kind: 'med', repeat_every: 1, repeat_unit: 'month' })
  await add(request, '/visits', { dog_id: dog.id, visited_on: day, reason: 'Checkup' })
  await add(request, '/weights', { dog_id: dog.id, weighed_on: shift(day, -30), weight_lb: 18.2 })
  await add(request, '/weights', { dog_id: dog.id, weighed_on: day, weight_lb: 18.6 })
  const enzo = await addDog(request, { name: 'Enzo' })
  await addItem(request, { dog_id: enzo.id, name: 'DHPP' })
  const none = await addDog(request, { name: 'Momo' })

  await page.goto(`/dogs/${dog.id}`)
  await page.getByText('All weights').click()
  await expectAccessible(page)
  for (const id of [enzo.id, none.id]) {
    await page.goto(`/dogs/${id}`)
    await expect(section(page, 'History')).toContainText('Nothing logged yet')
    await expectAccessible(page)
  }
  await page.goto(`/events/${late.id}`)
  await expect(field(page, 'Clinic')).toBeVisible()
  await expectAccessible(page)
  await button(page, 'Delete record').click()
  await expectAccessible(page)
  await page.goto('/events/999')
  await expect(heading(page)).toHaveText('That record no longer exists')
  await expectAccessible(page)
})

const NOTHING_SENT = "Couldn't check for newer changes, so this try saved nothing. Try again."

for (const how of ['the reload on coming back failed', 'Save comes before the reload', 'the app was never left']) {
  test(`saving keeps what the other person changed when ${how}`, async ({ page, request }) => {
    const { late } = await seedTwice(request)
    const path = `**/api/care-events/${late.id}`
    await page.goto(`/events/${late.id}`)
    await field(page, 'Clinic').fill('Oak Street')
    await replace(request, `/care-events/${late.id}`, { ...eventBody(late), tag_number: 'T-9' })

    let release = () => {}
    if (how.startsWith('the reload')) {
      await page.route(path, (route) => route.abort())
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await expect(page.getByRole('alert')).toBeVisible()
      await page.unroute(path)
    } else if (how.startsWith('Save')) {
      const held = new Promise<void>((resolve) => (release = resolve))
      let first = true
      await page.route(path, async (route) => {
        const isReload = first
        first = false
        if (isReload) await held
        // The page may have gone on without it.
        await route.continue().catch(() => {})
      })
      const asked = page.waitForRequest(path)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await asked
    }
    await button(page, 'Save').click()

    await expect(message(page)).toHaveText('Rabies saved for Takumi')
    release()
    expect((await events(request)).find(({ id }) => id === late.id)).toMatchObject({
      tag_number: 'T-9',
      clinic: 'Oak Street',
    })
  })
}

test('what the form does not show is not put back either', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const med = await addItem(request, { dog_id: dog.id, name: 'Chew', kind: 'med' })
  const event = await addEvent(request, { care_item_id: med.id, given_on: day, clinic: 'Elm Street', notes: 'x' })
  await page.goto(`/events/${event.id}`)
  await field(page, 'Notes').fill('With food')
  await replace(request, `/care-events/${event.id}`, { ...eventBody(event), clinic: 'Pine Street' })
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Chew saved for Takumi')
  expect(await events(request)).toMatchObject([{ clinic: 'Pine Street', notes: 'With food' }])
})

test('typing something and taking it back leaves the field to the other person', async ({ page, request }) => {
  const { day, late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  await field(page, 'Clinic').fill('Elm Street')
  await field(page, 'Given').fill(shift(day, -1))
  await field(page, 'Given').fill(day)
  await field(page, 'Tag number').fill('T-9')
  await replace(request, `/care-events/${late.id}`, {
    ...eventBody(late),
    given_on: shift(day, -2),
    clinic: 'Pine Street',
  })
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect((await events(request)).find(({ id }) => id === late.id)).toMatchObject({
    given_on: shift(day, -2),
    clinic: 'Pine Street',
    tag_number: 'T-9',
  })
})

test('saving a visit or weight keeps what the other person changed', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const visit = await add<Visit>(request, '/visits', { dog_id: dog.id, visited_on: day, reason: 'Checkup' })
  await page.goto(`/visits/${visit.id}`)
  await field(page, 'Clinic').fill('Elm Street')
  await replace(request, `/visits/${visit.id}`, {
    visited_on: shift(day, -1),
    clinic: null,
    reason: 'Limping',
    notes: 'Rest',
    document_id: null,
  })
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Visit saved for Takumi')
  expect(await list(request, '/visits')).toMatchObject([
    { visited_on: shift(day, -1), clinic: 'Elm Street', reason: 'Limping', notes: 'Rest' },
  ])

  const weight = await add<Weight>(request, '/weights', { dog_id: dog.id, weighed_on: day, weight_lb: 18 })
  await page.goto(`/weights/${weight.id}`)
  await field(page, 'Weight in pounds').fill('18.6')
  await replace(request, `/weights/${weight.id}`, { weighed_on: shift(day, -1), weight_lb: 18 })
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Weight saved for Takumi')
  expect(await list(request, '/weights')).toMatchObject([
    { weighed_on: shift(day, -1), weight_lb: 18.6 },
  ])
})

test('nothing is saved when the record cannot be read first', async ({ page, request }) => {
  const { late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  const sent: string[] = []
  const path = `**/api/care-events/${late.id}`
  await page.route(path, async (route) => {
    sent.push(route.request().method())
    if (route.request().method() === 'GET') return route.abort()
    await route.continue()
  })
  await button(page, 'Save').click()
  await expect(problem(page)).toHaveText(NOTHING_SENT)
  await expect(field(page, 'Clinic')).toHaveValue('Oak Street')
  expect(sent).toEqual(['GET'])

  await page.unroute(path)
  await remove(request, `/care-events/${late.id}`)
  await button(page, 'Save').click()
  await expect(problem(page)).toHaveText('That record no longer exists')
  await expect(field(page, 'Clinic')).toHaveValue('Oak Street')
})

test('a refusal because of the other person\'s change shows that change', async ({ page, request }) => {
  const { day, late } = await seedTwice(request)
  await replace(request, `/care-events/${late.id}`, { ...eventBody(late), given_on: shift(day, -20) })
  await page.goto(`/events/${late.id}`)
  await field(page, 'Next due').fill(shift(day, -5))
  await replace(request, `/care-events/${late.id}`, { ...eventBody(late), given_on: day })
  await button(page, 'Save').click()
  await expect(page.getByText('Must be after the date it was given')).toBeVisible()
  await expect(field(page, 'Given')).toHaveValue(day)
  await expect(field(page, 'Next due')).toHaveValue(shift(day, -5))
})

test('after a lost answer, a failed read and leaving never say it was not saved', async ({ page, request }) => {
  const { late } = await seedTwice(request)
  await page.goto(`/events/${late.id}`)
  await field(page, 'Clinic').fill('Oak Street')
  const path = `**/api/care-events/${late.id}`
  await page.route(path, async (route) => {
    if (route.request().method() === 'PUT') await route.fetch()
    await (route.request().method() === 'PUT' ? route.abort() : route.continue())
  })
  await button(page, 'Save').click()
  await expect(problem(page)).toHaveText("Couldn't confirm it saved. Save again to make sure.")

  await page.unroute(path)
  let release!: () => void
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(path, async (route) => {
    await held
    await route.abort()
  })
  const asked = page.waitForRequest(path)
  await button(page, 'Save').click()
  await asked
  await page.getByRole('link', { name: 'Back to Takumi' }).click()
  await expect(rows(page, 'History')).toHaveCount(2)
  release()
  await expect(message(page)).toHaveText("Couldn't confirm Rabies for Takumi was saved")
})

for (const where of ['Add', 'Edit']) {
  test(`${where}: a save that fails while Dogs is opening is still told`, async ({ page, request }) => {
    const { dog, late } = await seedTwice(request)
    await page.goto(where === 'Add' ? `/add?type=weight&dog=${dog.id}` : `/events/${late.id}`)
    await field(page, where === 'Add' ? 'Weight in pounds' : 'Clinic').fill('20')
    let fail!: () => void
    const failed = new Promise<void>((resolve) => (fail = resolve))
    await page.route(/\/api\/(weights|care-events\/\d+)$/, async (route) => {
      if (route.request().method() === 'GET') return route.continue()
      await failed
      await route.fulfill({ status: 409, json: { detail: 'No' } })
    })
    let list!: () => void
    const listed = new Promise<void>((resolve) => (list = resolve))
    const sent = page.waitForRequest((each) => ['POST', 'PUT'].includes(each.method()))
    await button(page, where === 'Add' ? 'Save weight' : 'Save').click()
    await sent
    await page.route('**/api/dogs', async (route) => {
      await listed
      await route.continue()
    })
    await page.getByRole('link', { name: where === 'Add' ? 'Close' : 'Back to Takumi' }).click()
    await page.getByRole('link', { name: 'Dogs', exact: true }).click()
    await expect(page).toHaveURL('/dogs')
    const text = `${where === 'Add' ? 'Weight' : 'Rabies'} for Takumi wasn't saved`
    fail()
    await expect(message(page)).toHaveText(text)
    list()
    await expect(page).toHaveURL(`/dogs/${dog.id}`)
    await expect(section(page, 'History')).toBeVisible()
    await expect(message(page)).toHaveText(text)

    await page.getByRole('link', { name: 'Today', exact: true }).click()
    await expect(message(page)).toHaveText('')
  })
}
