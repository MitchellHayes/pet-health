import type { APIRequestContext, Locator, Page } from '@playwright/test'

import { shortDay } from '../src/dates.ts'
import type { CareEvent, CareItem, Pet, Visit, Weight } from '../src/types.ts'
import {
  addPet,
  addEvent,
  addItem,
  addWeight,
  expect,
  expectAccessible,
  list,
  replace,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

test.beforeEach(({ request }) => reset(request))

const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page | Locator, label: string) => page.getByLabel(label, { exact: true })
const message = (page: Page) => page.getByRole('status')
const chosen = (page: Page, label: string) => field(page, label).locator('option:checked')
/** The way out of a form for something new. */
const close = (page: Page) => page.getByRole('link', { name: 'Close', exact: true })
const problem = (page: Page) => page.locator('[data-problem]').first()

const ADD_NEW = 'Add a new one…'
const SHOT_HINT =
  'Copy the due date from the paperwork. If none is printed, leave it blank and ask the vet.'

const events = (request: APIRequestContext) => list<CareEvent>(request, '/care-events')
const items = (request: APIRequestContext) => list<CareItem>(request, '/care-items')

/** Two pets, each with a shot, and Takumi with a monthly med. */
async function seed(request: APIRequestContext) {
  const day = await today(request)
  const takumi = await addPet(request)
  const enzo = await addPet(request, { name: 'Enzo' })
  const shot = await addItem(request, { pet_id: takumi.id, name: 'Bordetella' })
  const rabies = await addItem(request, { pet_id: takumi.id, name: 'Rabies', is_rabies: true })
  const enzoShot = await addItem(request, { pet_id: enzo.id, name: 'DHPP' })
  const med = await addItem(request, {
    pet_id: takumi.id,
    kind: 'med',
    name: 'Chew',
    repeat_every: 1,
    repeat_unit: 'month',
  })
  return { day, takumi, enzo, shot, rabies, enzoShot, med }
}

const open = (page: Page, item: CareItem) =>
  page.goto(`/add?type=${item.kind}&pet=${item.pet_id}&item=${item.id}`)

const isPost = (route: { request(): { method(): string } }) => route.request().method() === 'POST'

/** Saves the next record, but loses the server's answer. */
async function loseAnswer(page: Page, path: string) {
  let lost = false
  await page.route(`**/api/${path}`, async (route) => {
    if (!isPost(route) || lost) return route.continue()
    lost = true
    await route.fetch()
    await route.abort()
  })
}

test('a shot from Today to saved, in at most 6 taps', async ({ page, request }) => {
  const { day, takumi, shot } = await seed(request)
  let taps = 0
  const tap = async (target: Locator) => {
    taps++
    await target.click()
  }

  await page.goto('/')
  await tap(page.getByRole('link', { name: 'Add a record' }))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Log a vaccine')
  await expect(button(page, 'Vaccine')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Takumi')).toHaveAttribute('aria-pressed', 'true')
  // One tap opens the phone's list and one picks from it.
  taps += 2
  await field(page, 'Vaccine').selectOption('Bordetella')
  await expect(field(page, 'Given')).toHaveValue(day)
  await tap(field(page, 'Next due'))
  await field(page, 'Next due').fill(shift(day, 365))
  await tap(button(page, 'Save vaccine'))

  await expect(page).toHaveURL(`/pets/${takumi.id}`)
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  expect(taps).toBeLessThanOrEqual(6)
  expect(await events(request)).toMatchObject([
    { care_item_id: shot.id, given_on: day, next_due_as_printed: shift(day, 365) },
  ])
})

test('every detail of a rabies shot is saved', async ({ page, request }) => {
  const { day, rabies, shot } = await seed(request)
  await open(page, shot)
  await expect(field(page, 'Tag number')).toHaveCount(0)

  await field(page, 'Vaccine').selectOption('Rabies')
  await field(page, 'Given').fill(shift(day, -3))
  await field(page, 'Tag number').fill('T-1')
  await field(page, 'Clinic').fill('Elm Street')
  await expect(field(page, 'Lot number')).toBeHidden()
  await page.getByText('More details').click()
  await field(page, 'Product').fill('Brand')
  await field(page, 'Lot number').fill('L-1')
  await field(page, 'How long it lasts').fill('3 years')
  await field(page, 'Notes').fill('Left leg')
  await button(page, 'Save vaccine').click()

  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await events(request)).toMatchObject([
    {
      care_item_id: rabies.id,
      given_on: shift(day, -3),
      next_due_as_printed: null,
      tag_number: 'T-1',
      clinic: 'Elm Street',
      product: 'Brand',
      lot_number: 'L-1',
      duration_label: '3 years',
      notes: 'Left leg',
    },
  ])
})

test('a tag number typed before changing to another vaccine is not saved', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await field(page, 'Tag number').fill('T-1')
  await field(page, 'Vaccine').selectOption('Bordetella')
  await button(page, 'Save vaccine').click()

  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  expect(await events(request)).toMatchObject([{ tag_number: null }])
})

test('a shot with no due date is saved as needing one', async ({ page, request }) => {
  const { shot, takumi } = await seed(request)
  const asked: string[] = []
  page.on('request', (each) => void (each.url().includes('suggested') && asked.push(each.url())))

  await open(page, shot)
  await expect(field(page, 'Next due')).toHaveValue('')
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(SHOT_HINT)
  await button(page, 'Save vaccine').click()

  await expect(page).toHaveURL(`/pets/${takumi.id}`)
  await expect(
    page.getByRole('region', { name: 'Vaccines' }).getByRole('listitem').filter({ hasText: 'Bordetella' }),
  ).toContainText('Date needed')
  expect(asked).toEqual([])
  expect(await events(request)).toMatchObject([{ next_due_as_printed: null }])
  await page.goto('/')
  await expect(
    page.getByRole('region', { name: 'Needs a due date' }).getByRole('listitem').filter({ hasText: 'Bordetella' }),
  ).toContainText('Takumi, date needed')
})

test('a monthly med is suggested a date, until it is edited', async ({ page, request }) => {
  const { day, med } = await seed(request)
  // The latest January 31, which is within the past year.
  const year = day > `${day.slice(0, 4)}-01-31` ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1
  const lastOfFebruary = new Date(Date.UTC(year, 2, 0)).toISOString().slice(0, 10)

  await open(page, med)
  const due = field(page, 'Next due')
  await expect(due).toHaveValue(/^\d{4}-/)
  await expect(due).toHaveAccessibleDescription('Suggested: every month. Change it if you need to.')

  await field(page, 'Given').fill(`${year}-01-31`)
  await expect(due).toHaveValue(lastOfFebruary)

  await due.fill(shift(lastOfFebruary, 3))
  await expect(due).toHaveAccessibleDescription('')
  await field(page, 'Given').fill(`${year}-01-30`)
  await button(page, 'Save dose').click()

  await expect(message(page)).toHaveText('Chew saved for Takumi')
  expect(await events(request)).toMatchObject([
    { given_on: `${year}-01-30`, next_due_as_printed: shift(lastOfFebruary, 3) },
  ])
})

test('the suggestion follows the medicine', async ({ page, request }) => {
  const { day, takumi, med } = await seed(request)
  await addItem(request, {
    pet_id: takumi.id, kind: 'med', name: 'Pill', repeat_every: 2, repeat_unit: 'day',
  })
  await addItem(request, { pet_id: takumi.id, kind: 'med', name: 'Drops' })
  await open(page, med)

  await field(page, 'Medicine').selectOption('Pill')
  await expect(field(page, 'Next due')).toHaveValue(shift(day, 2))
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(/every 2 days/)
  await field(page, 'Medicine').selectOption('Drops')
  await expect(field(page, 'Next due')).toHaveValue('')

  // It doesn't repeat, so there is nothing to ask about.
  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Drops saved for Takumi')
})

test('with no suggestion the date is asked for, once', async ({ page, request }) => {
  const { med } = await seed(request)
  await page.route('**/suggested-next-due?*', (route) => route.fulfill({ status: 500, body: '' }))
  await page.route('**/api/care-events', (route) => route.fulfill({ status: 400, json: { detail: 'No' } }))
  await open(page, med)
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(
    "Couldn't suggest a date. Enter the next due date.",
  )
  await expect(field(page, 'Next due')).toHaveValue('')

  await button(page, 'Save dose').click()
  const dialog = page.getByRole('dialog', { name: 'Save without a next due date?' })
  await expect(dialog).toBeVisible()
  await button(dialog, 'Cancel').click()
  await expect(dialog).toHaveCount(0)
  expect(await events(request)).toEqual([])

  await button(page, 'Save dose').click()
  await button(dialog, 'Save').click()
  await expect(problem(page)).toHaveText('No')

  await page.unroute('**/api/care-events')
  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Chew saved for Takumi')
  expect(await events(request)).toMatchObject([{ next_due_as_printed: null }])
})

test('a suggestion still on its way is not skipped over', async ({ page, request }) => {
  const { med } = await seed(request)
  let answer!: () => void
  const released = new Promise<void>((resolve) => (answer = resolve))
  await page.route('**/suggested-next-due?*', async (route) => {
    await released
    await route.continue()
  })
  await open(page, med)
  await button(page, 'Save dose').click()

  await expect(field(page, 'Next due')).toHaveAccessibleDescription(/Still looking up a date/)
  expect(await events(request)).toEqual([])
  answer()
  await expect(field(page, 'Next due')).toHaveValue(/^\d{4}-/)
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(
    'Suggested: every month. Change it if you need to.',
  )
  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Chew saved for Takumi')
})

test('a new vaccine is added in place, once, even if saving the shot fails', async ({ page, request }) => {
  const takumi = await addPet(request)
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  const added = page.getByRole('group', { name: 'New vaccine' })
  await field(added, 'Name').fill('Lepto')
  await button(added, 'Add vaccine').click()

  await expect(message(page)).toHaveText('Added Lepto')
  await expect(added).toHaveCount(0)
  await expect(chosen(page, 'Vaccine')).toHaveText('Lepto')
  await expect(field(page, 'Vaccine')).toBeFocused()
  expect(await items(request)).toMatchObject([{ name: 'Lepto', pet_id: takumi.id, kind: 'shot' }])
  expect(await events(request)).toEqual([])

  await page.route('**/api/care-events', (route) => route.fulfill({ status: 400, json: { detail: 'No' } }))
  await field(page, 'Clinic').fill('Elm Street')
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText('No')
  await expect(problem(page)).toBeFocused()
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')

  await page.unroute('**/api/care-events')
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Lepto saved for Takumi')
  expect(await items(request)).toHaveLength(1)
  expect(await events(request)).toMatchObject([{ clinic: 'Elm Street' }])
})

test('a new vaccine stays chosen when the list cannot be loaded again', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await page.route('**/api/care-items', (route) => (isPost(route) ? route.continue() : route.abort()))
  await field(page, 'Name').fill('Lepto')
  await button(page, 'Add vaccine').click()

  await expect(chosen(page, 'Vaccine')).toHaveText('Lepto')
})

test('adding a vaccine whose answer is lost finds it and picks it', async ({ page, request }) => {
  await addPet(request)
  await loseAnswer(page, 'care-items')
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  await button(page, 'Add vaccine').click()

  await expect(message(page)).toHaveText('Added Lepto')
  await expect(chosen(page, 'Vaccine')).toHaveText('Lepto')
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Lepto saved for Takumi')
  expect(await items(request)).toHaveLength(1)
})

test('errors in the new vaccine and in the shot are both shown', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await button(page, 'Add vaccine').click()
  await expect(field(page, 'Name')).toBeFocused()
  await expect(field(page, 'Name')).toHaveAccessibleDescription('Fill this in')

  await button(page, 'Save vaccine').click()
  await expect(field(page, 'Vaccine')).toBeFocused()
  await expect(field(page, 'Vaccine')).toHaveAccessibleDescription('Choose a vaccine, or add a new one')
  await expect(field(page, 'Name')).toHaveAccessibleDescription('Fill this in')

  // Typing the name clears its own error, and leaves the other.
  await field(page, 'Name').fill('Lepto')
  await expect(field(page, 'Name')).toHaveAccessibleDescription('')
  await expect(field(page, 'Vaccine')).toHaveAccessibleDescription('Choose a vaccine, or add a new one')
  await button(page, 'Add vaccine').click()
  await expect(field(page, 'Vaccine')).toHaveAccessibleDescription('')
  expect(await events(request)).toEqual([])
})

test('focus goes to the error that was just found, past one left in the new vaccine', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await button(page, 'Add vaccine').click()
  await expect(field(page, 'Name')).toBeFocused()

  await field(page, 'Vaccine').selectOption('')
  await field(page, 'Given').fill('')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await button(page, 'Add vaccine').click()
  await expect(field(page, 'Name')).toBeFocused()
  await field(page, 'Given').fill(await today(request))
  // Typed partway, so that the date is what the outer form complains about too.
  await field(page, 'Next due').pressSequentially('12')
  await button(page, 'Save vaccine').click()

  await expect(field(page, 'Vaccine')).toBeFocused()
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(/Finish the date, or clear it/)
})

test('a second record on one day is allowed, and says who logged the first', async ({ page, request }) => {
  const { day, shot } = await seed(request)
  const first = await addEvent(request, { care_item_id: shot.id, given_on: day })
  const name = first.created_by.split('@')[0]
  await open(page, shot)

  const notice = page.getByText(
    `Already logged for ${shortDay(day)} by ${name}. Saving adds a second record.`,
  )
  await expect(notice).toBeVisible()
  await field(page, 'Given').fill(shift(day, -1))
  await expect(notice).toHaveCount(0)
  await field(page, 'Given').fill(day)
  await expect(notice).toBeVisible()
  await button(page, 'Save vaccine').click()

  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  expect(await events(request)).toHaveLength(2)
})

test('a visit and a weight are saved', async ({ page, request }) => {
  const { day, takumi, enzo } = await seed(request)
  await page.goto(`/add?type=visit&pet=${enzo.id}`)
  await field(page, 'Clinic').fill('Elm Street')
  await field(page, 'Reason').fill('Checkup')
  await field(page, 'Notes').fill('All well')
  await button(page, 'Save visit').click()
  await expect(page).toHaveURL(`/pets/${enzo.id}`)
  await expect(message(page)).toHaveText('Visit saved for Enzo')
  expect(await list<Visit>(request, '/visits')).toMatchObject([
    { pet_id: enzo.id, visited_on: day, clinic: 'Elm Street', reason: 'Checkup', notes: 'All well' },
  ])

  await page.goto(`/add?type=weight&pet=${takumi.id}`)
  await expect(field(page, 'Weight in pounds')).toHaveAttribute('inputmode', 'decimal')
  await field(page, 'Weight in pounds').fill('0')
  await button(page, 'Save weight').click()
  await expect(field(page, 'Weight in pounds')).toHaveAccessibleDescription('Must be more than 0')
  await expect(field(page, 'Weight in pounds')).toBeFocused()
  await field(page, 'Weight in pounds').fill('18.4')
  await button(page, 'Save weight').click()
  await expect(page).toHaveURL(`/pets/${takumi.id}`)
  await expect(message(page)).toHaveText('Weight saved for Takumi')
  expect(await list<Weight>(request, '/weights')).toMatchObject([
    { pet_id: takumi.id, weighed_on: day, weight_lb: 18.4 },
  ])
})

test('the clinic is remembered for the next record', async ({ page, request }) => {
  const { shot, rabies } = await seed(request)
  await open(page, shot)
  await expect(field(page, 'Clinic')).toHaveValue('')
  await field(page, 'Clinic').fill('Elm Street')
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')

  await open(page, rabies)
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
  await button(page, 'Visit').click()
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
})

test('switching pet clears the item, and switching tab keeps the pet and date', async ({ page, request }) => {
  const { day, shot, enzoShot } = await seed(request)
  await open(page, shot)
  await field(page, 'Given').fill(shift(day, -5))
  await field(page, 'Clinic').fill('Elm Street')

  await button(page, 'Enzo').click()
  await expect(chosen(page, 'Vaccine')).toHaveText('Choose one')
  await expect(field(page, 'Vaccine').locator('option')).toHaveText(['Choose one', enzoShot.name, ADD_NEW])
  await expect(field(page, 'Given')).toHaveValue(shift(day, -5))

  for (const [tab, label] of [['Visit', 'Date'], ['Weight', 'Date'], ['Med', 'Given']]) {
    await button(page, tab).click()
    await expect(button(page, 'Enzo')).toHaveAttribute('aria-pressed', 'true')
    await expect(field(page, label)).toHaveValue(shift(day, -5))
  }
  // Going back to a tab finds what was typed there.
  await button(page, 'Vaccine').click()
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
})

test('an expired session keeps the form, and saves it once', async ({ page, request }) => {
  const { day, rabies, takumi } = await seed(request)
  await page.route('**/api/care-events', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await open(page, rabies)
  await field(page, 'Given').fill(shift(day, -2))
  await field(page, 'Tag number').fill('T-1')
  await page.getByText('More details').click()
  await field(page, 'Notes').fill('Left leg')
  await button(page, 'Save vaccine').click()

  const signIn = button(page, 'Sign in again')
  await expect(signIn).toBeVisible()
  await page.unroute('**/api/care-events')
  await signIn.click()

  await expect(message(page)).toHaveText('We kept what you typed')
  await expect(page).toHaveURL(`/add?type=shot&pet=${takumi.id}&item=${rabies.id}`)
  await expect(chosen(page, 'Vaccine')).toHaveText('Rabies')
  await expect(field(page, 'Given')).toHaveValue(shift(day, -2))
  await expect(field(page, 'Tag number')).toHaveValue('T-1')
  await expect(field(page, 'Notes')).toBeVisible()
  await expect(field(page, 'Notes')).toHaveValue('Left leg')
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await events(request)).toMatchObject([
    { given_on: shift(day, -2), tag_number: 'T-1', notes: 'Left leg' },
  ])

  await page.getByRole('link', { name: 'Add a record' }).click()
  await expect(field(page, 'Given')).toHaveValue(day)
  await expect(field(page, 'Notes')).toHaveValue('')
  await page.goto('/')
  await expect(page).toHaveURL('/')
})

test('the date saving was tried with stays, even when signing in takes past midnight', async ({ page, request }) => {
  const { day, shot } = await seed(request)
  await page.route('**/api/care-events', (route) => route.fulfill({ status: 401, json: {} }))
  await open(page, shot)
  // Nothing is typed: the vaccine and today's date were already right.
  await button(page, 'Save vaccine').click()
  await expect(button(page, 'Sign in again')).toBeVisible()
  await page.route('**/api/today', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), today: shift(day, 1) } })
  })
  await button(page, 'Sign in again').click()

  await expect(message(page)).toHaveText('We kept what you typed')
  await expect(field(page, 'Given')).toHaveValue(day)
})

test('signing in twice in a row still keeps the form', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  await field(page, 'Clinic').fill('Elm Street')
  await page.route(/\/api\/(?!sign-in)/, (route) => route.fulfill({ status: 401, json: {} }))
  await button(page, 'Save vaccine').click()
  await button(page, 'Sign in again').click()
  // Still signed out, so the form never appears.
  await expect(page).toHaveURL(/\/add\?/)
  await expect(field(page, 'Clinic')).toHaveCount(0)
  // Both of those can pass while the page is still loading. This says it has been refused again.
  await expect(button(page, 'Sign in again')).toBeVisible()

  await page.unroute(/\/api\/(?!sign-in)/)
  await button(page, 'Sign in again').click()
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
})

test('a half-typed new vaccine comes back after signing in', async ({ page, request }) => {
  await addPet(request)
  await page.route('**/api/care-items', (route) =>
    isPost(route) ? route.fulfill({ status: 401, json: {} }) : route.continue(),
  )
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  await button(page, 'Add vaccine').click()
  await button(page, 'Sign in again').click()

  await expect(message(page)).toHaveText('We kept what you typed')
  await expect(field(page, 'Name')).toHaveValue('Lepto')
})

test('what was typed is not put into a form opened another way', async ({ page, request }) => {
  const { shot, enzoShot } = await seed(request)
  await open(page, shot)
  await field(page, 'Clinic').fill('Elm Street')
  await close(page).click()
  await page.getByRole('link', { name: `Log it ${enzoShot.name} for Enzo` }).click()
  await expect(field(page, 'Clinic')).toHaveValue('')

  await field(page, 'Clinic').fill('Elm Street')
  await open(page, shot)
  await expect(field(page, 'Clinic')).toHaveValue('')
  await expect(message(page)).toHaveText('')
})

test('only a page of this app is gone back to', async ({ page, request }) => {
  await seed(request)
  await page.goto('/')
  for (const address of ['https://example.com/', '//example.com/', '/\\example.com', '/x/..//example.com', 'javascript:alert(1)']) {
    await page.evaluate((value) => {
      localStorage.setItem('return-to', value)
      localStorage.setItem('last-typed', JSON.stringify({ address: value, at: Date.now() }))
    }, address)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/\w/)
    await expect(page).toHaveURL('/')
    expect(await page.evaluate(() => localStorage.getItem('return-to'))).toBeNull()
  }
})

test('a lost answer never says it failed, and shows what was logged before a retry', async ({ page, request }) => {
  const { day, shot } = await seed(request)
  await loseAnswer(page, 'care-events')
  await open(page, shot)
  await field(page, 'Clinic').fill('Elm Street')
  await button(page, 'Save vaccine').click()

  await expect(problem(page)).toHaveText(
    "Couldn't confirm it saved. Check what is already logged for that day before saving again.",
  )
  await expect(page.getByText(`Already logged for ${shortDay(day)} by`)).toBeVisible()
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
  expect(await events(request)).toHaveLength(1)
})

test('after losing the connection, a retry first shows what was logged', async ({ page, request }) => {
  const { day, shot } = await seed(request)
  await open(page, shot)
  await expect(field(page, 'Vaccine')).toBeVisible()
  let down = false
  await page.route('**/api/care-events', async (route) => {
    down = true
    await route.fetch()
    await route.abort()
  })
  await page.route('**/api/care-events?*', (route) => (down ? route.abort() : route.continue()))
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText(
    "Couldn't confirm it saved, or check what is already logged. Try again when you are back online.",
  )
  // Still out of reach: nothing more is sent.
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText(/^Couldn't confirm it saved, or check/)
  expect(await events(request)).toHaveLength(1)

  await page.unroute('**/api/care-events')
  await page.unroute('**/api/care-events?*')
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText(
    'Something is already logged for that day. Save again to add another record.',
  )
  await expect(page.getByText(`Already logged for ${shortDay(day)} by`)).toBeVisible()
  expect(await events(request)).toHaveLength(1)
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  expect(await events(request)).toHaveLength(2)
})

for (const [type, path, label] of [['visit', 'visits', 'Reason'], ['weight', 'weights', 'Weight in pounds']]) {
  test(`a lost answer for a ${type} shows what was logged`, async ({ page, request }) => {
    const { day } = await seed(request)
    await loseAnswer(page, path)
    await page.goto(`/add?type=${type}`)
    await field(page, label).fill('18')
    await button(page, `Save ${type}`).click()

    await expect(problem(page)).toHaveText(/^Couldn't confirm it saved. Check what is already logged/)
    await expect(
      page.getByText(`Already logged for ${shortDay(day)}. Saving adds a second record.`),
    ).toBeVisible()
    await expect(field(page, label)).toHaveValue('18')
    expect(await list(request, `/${path}`)).toHaveLength(1)
  })
}

test('a double tap saves once', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  await expect(chosen(page, 'Vaccine')).toHaveText('Bordetella')
  await button(page, 'Save vaccine').dblclick()
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  expect(await events(request)).toHaveLength(1)
})

test('leaving during a save still says how it went', async ({ page, request }) => {
  const { shot } = await seed(request)
  let release!: (fail: boolean) => void
  const hold = async () => {
    const released = new Promise<boolean>((resolve) => (release = resolve))
    await page.route('**/api/care-events', async (route) =>
      (await released) ? route.fulfill({ status: 400, json: { detail: 'No' } }) : route.continue(),
    )
  }
  await hold()
  await open(page, shot)
  let sent = page.waitForRequest((each) => each.method() === 'POST')
  await button(page, 'Save vaccine').click()
  await sent
  await close(page).click()
  await expect(page).toHaveURL('/')
  // Until the form has gone, an answer is still the form's to show.
  await expect(close(page)).toHaveCount(0)
  release(true)
  await expect(message(page)).toHaveText("Bordetella for Takumi wasn't saved")

  await page.unroute('**/api/care-events')
  await hold()
  await open(page, shot)
  sent = page.waitForRequest((each) => each.method() === 'POST')
  await button(page, 'Save vaccine').click()
  await sent
  await close(page).click()
  await expect(page.getByRole('region', { name: 'Needs a due date' })).toContainText('Bordetella')
  await expect(page.getByText('Given today')).toHaveCount(0)
  release(false)
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  // The screen loaded before it was saved, and catches up.
  await expect(page.getByText('Given today')).toBeVisible()
})

/** Holds the posts to `path` until the function it gives is called. */
async function holdPosts(page: Page, path: string) {
  let release!: () => void
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route(`**/api/${path}`, async (route) => {
    if (isPost(route)) await released
    await route.continue()
  })
  return release
}

const nextPost = (page: Page) => page.waitForRequest((each) => each.method() === 'POST')

test('tabs, pets and the vaccine wait while saving', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  const waits = [button(page, 'Weight'), button(page, 'Enzo'), field(page, 'Vaccine')]

  let release = await holdPosts(page, 'care-items')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  let sent = nextPost(page)
  await button(page, 'Add vaccine').click()
  await sent
  for (const control of waits) await expect(control).toBeDisabled()
  release()
  await expect(chosen(page, 'Vaccine')).toHaveText('Lepto')
  for (const control of waits) await expect(control).toBeEnabled()

  release = await holdPosts(page, 'care-events')
  sent = nextPost(page)
  await button(page, 'Save vaccine').click()
  await sent
  for (const control of waits) await expect(control).toBeDisabled()
  release()
  await expect(message(page)).toHaveText('Lepto saved for Takumi')
})

test('a save that ends late leaves the next form alone', async ({ page, request }) => {
  const { shot, takumi } = await seed(request)
  const release = await holdPosts(page, 'care-events')
  await open(page, shot)
  await page.getByText('More details').click()
  await field(page, 'Lot number').fill('L-OLD')
  const sent = nextPost(page)
  await button(page, 'Save vaccine').click()
  await sent
  await close(page).click()
  await expect(page).toHaveURL('/')
  await page.getByRole('link', { name: 'Add a record' }).click()
  await page.getByText('More details').click()
  await expect(field(page, 'Lot number')).toHaveValue('')
  await field(page, 'Lot number').fill('L-NEW')
  release()
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  await expect(field(page, 'Lot number')).toHaveValue('L-NEW')

  // What the late save cleared was its own: this is still there after another tab.
  expect(await page.evaluate(() => localStorage.getItem('draft:new:shot'))).toContain('L-NEW')
  await button(page, 'Weight').click()
  await button(page, 'Vaccine').click()
  await expect(field(page, 'Lot number')).toHaveValue('L-NEW')
  await field(page, 'Vaccine').selectOption('Rabies')
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  await expect(page).toHaveURL(`/pets/${takumi.id}`)
  expect((await events(request)).map((each) => each.lot_number).sort()).toEqual(['L-NEW', 'L-OLD'])
})

test('leaving after a lost answer never says it was not saved', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  await expect(chosen(page, 'Vaccine')).toHaveText('Bordetella')
  let down = false
  await page.route('**/api/care-events', async (route) => {
    down = true
    await route.fetch()
    await route.abort()
  })
  await page.route('**/api/care-events?*', (route) => (down ? route.abort() : route.continue()))
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText(/^Couldn't confirm it saved/)

  // The next try finds the record, but only after the person has left.
  await page.unroute('**/api/care-events?*')
  let release!: () => void
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/care-events?*', async (route) => {
    await released
    await route.continue()
  })
  const asked = page.waitForRequest(/care-events\?/)
  await button(page, 'Save vaccine').click()
  await asked
  await close(page).click()
  await expect(page).toHaveURL('/')
  // Until the form has gone, an answer is still the form's to show.
  await expect(close(page)).toHaveCount(0)
  release()
  await expect(message(page)).toHaveText("Couldn't confirm Bordetella for Takumi was saved")
  expect(await events(request)).toHaveLength(1)
})

test('another medicine gets its own suggestion, not the date edited for the last one', async ({ page, request }) => {
  const { day, takumi, med } = await seed(request)
  await addItem(request, {
    pet_id: takumi.id, kind: 'med', name: 'Pill', repeat_every: 1, repeat_unit: 'day',
  })
  const due = field(page, 'Next due')
  await open(page, med)
  await expect(due).toHaveValue(/^\d{4}-/)
  await due.fill(shift(day, 33))
  await field(page, 'Medicine').selectOption('Pill')
  await expect(due).toHaveValue(shift(day, 1))
  await expect(due).toHaveAccessibleDescription(/every day/)

  // The same by way of no medicine at all, and of another tab.
  await due.fill(shift(day, 5))
  await field(page, 'Medicine').selectOption('')
  await field(page, 'Medicine').selectOption('Chew')
  await expect(due).toHaveAccessibleDescription(/every month/)
  await due.fill(shift(day, 33))
  await button(page, 'Weight').click()
  await button(page, 'Med').click()
  await field(page, 'Medicine').selectOption('Pill')
  await expect(due).toHaveValue(shift(day, 1))
  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Pill saved for Takumi')
  expect(await events(request)).toMatchObject([{ next_due_as_printed: shift(day, 1) }])
})

test('going without a date is asked about for each medicine', async ({ page, request }) => {
  const { takumi, med } = await seed(request)
  await addItem(request, {
    pet_id: takumi.id, kind: 'med', name: 'Pill', repeat_every: 1, repeat_unit: 'day',
  })
  await page.route('**/suggested-next-due?*', (route) => route.fulfill({ status: 500, body: '' }))
  await page.route('**/api/care-events', (route) => route.fulfill({ status: 400, json: { detail: 'No' } }))
  await open(page, med)
  const dialog = page.getByRole('dialog', { name: 'Save without a next due date?' })
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(/^Couldn't suggest/)
  await button(page, 'Save dose').click()
  await button(dialog, 'Save').click()
  await expect(problem(page)).toHaveText('No')

  await field(page, 'Medicine').selectOption('Pill')
  await expect(field(page, 'Next due')).toHaveAccessibleDescription(/^Couldn't suggest/)
  await button(page, 'Save dose').click()
  await expect(dialog).toBeVisible()
})

test('what belongs to one pet or shot does not follow to the next pet', async ({ page, request }) => {
  const { day, enzo, rabies } = await seed(request)
  await addItem(request, { pet_id: enzo.id, name: 'Rabies', is_rabies: true })
  await open(page, rabies)
  await field(page, 'Tag number').fill('TAK-1')
  await field(page, 'Next due').fill(shift(day, 900))
  await field(page, 'Clinic').fill('Elm Street')
  await page.getByText('More details').click()
  await field(page, 'Lot number').fill('L-1')

  // Correcting the vaccine for the same pet keeps what was copied from the paperwork.
  await field(page, 'Vaccine').selectOption('Bordetella')
  await expect(field(page, 'Next due')).toHaveValue(shift(day, 900))
  await field(page, 'Vaccine').selectOption('Rabies')
  await expect(field(page, 'Tag number')).toHaveValue('TAK-1')

  // Even when the pet is changed on another tab.
  await button(page, 'Weight').click()
  await button(page, 'Enzo').click()
  await button(page, 'Vaccine').click()
  await field(page, 'Vaccine').selectOption('Rabies')
  await expect(field(page, 'Tag number')).toHaveValue('')
  await expect(field(page, 'Next due')).toHaveValue('')
  await expect(field(page, 'Lot number')).toHaveValue('')
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
})

test('leaving while a vaccine is being added says how it went, and lists it', async ({ page, request }) => {
  await addPet(request)
  const release = await holdPosts(page, 'care-items')
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  const sent = nextPost(page)
  await button(page, 'Add vaccine').click()
  await sent
  await close(page).click()
  await expect(page).toHaveURL('/')
  await page.getByRole('link', { name: 'Add a record' }).click()
  await expect(field(page, 'Vaccine').locator('option')).toHaveText(['Choose one', ADD_NEW])
  release()
  await expect(message(page)).toHaveText('Added Lepto')
  await expect(field(page, 'Vaccine').locator('option')).toHaveText(['Choose one', 'Lepto', ADD_NEW])
})

test('nothing is saved when what is already logged cannot be read', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  await expect(chosen(page, 'Vaccine')).toHaveText('Bordetella')
  await page.route('**/api/care-events?*', (route) => route.abort())
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText(
    "Couldn't check what is already logged, so nothing was saved. Try again.",
  )
  expect(await events(request)).toEqual([])
})

test('a dose the other person just logged is shown before saving', async ({ page, request }) => {
  const { day, med } = await seed(request)
  await open(page, med)
  await expect(field(page, 'Next due')).toHaveValue(/^\d{4}-/)
  await page.waitForLoadState('networkidle')
  await expect(page.getByText(/^Already logged/)).toHaveCount(0)
  await addEvent(request, { care_item_id: med.id, given_on: day })

  await button(page, 'Save dose').click()
  await expect(problem(page)).toHaveText(
    'Something is already logged for that day. Save again to add another record.',
  )
  await expect(page.getByText(`Already logged for ${shortDay(day)} by`)).toBeVisible()
  expect(await events(request)).toHaveLength(1)

  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Chew saved for Takumi')
  expect(await events(request)).toHaveLength(2)
})

test('errors with no field on the screen are shown too', async ({ page, request }) => {
  const { shot } = await seed(request)
  await page.route('**/api/care-events', (route) =>
    route.fulfill({
      status: 422,
      json: {
        detail: [
          { loc: ['body', 'tag_number'], msg: 'Tag trouble' },
          { loc: ['body', 'notes'], msg: 'Notes trouble' },
        ],
      },
    }),
  )
  await open(page, shot)
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText('Tag trouble')
  // It is under More details, which opens for it.
  await expect(field(page, 'Notes')).toBeFocused()
  await expect(field(page, 'Notes')).toHaveAccessibleDescription('Notes trouble')
})

test('an address naming what is gone still opens a form to use', async ({ page, request }) => {
  const { day, takumi, enzo, shot, med } = await seed(request)
  await replace(request, `/care-items/${shot.id}`, {
    name: shot.name, initial_next_due: null, repeat_every: null, repeat_unit: null, is_rabies: false, active: false,
  })
  for (const search of [
    `type=shot&pet=${takumi.id}&item=${shot.id}`,
    `item=${shot.id}`,
    'item=999999',
    'pet=999999',
    'type=lab&pet=x&item=x',
    `type=shot&pet=${takumi.id}&item=${med.id}`,
    `pet=${enzo.id}&item=${med.id}`,
  ]) {
    await page.goto(`/add?${search}`)
    await expect(chosen(page, 'Vaccine'), search).toHaveText('Choose one')
    await expect(field(page, 'Given')).toHaveValue(day)
    await expect(page.locator('[role=group][aria-label=Pet] [aria-pressed=true]')).toHaveCount(1)
  }
  await field(page, 'Vaccine').selectOption('DHPP')
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('DHPP saved for Enzo')

  // An item says its pet and kind by itself.
  await page.goto(`/add?item=${med.id}`)
  await expect(chosen(page, 'Medicine')).toHaveText('Chew')
  await expect(button(page, 'Takumi')).toHaveAttribute('aria-pressed', 'true')
})

test('each tab is accessible, also with errors', async ({ page, request }) => {
  const { day, shot, rabies } = await seed(request)
  await addEvent(request, { care_item_id: shot.id, given_on: day })
  await open(page, rabies)
  await field(page, 'Vaccine').selectOption('Bordetella')
  await expect(page.getByText(/^Already logged/)).toBeVisible()
  await expect(button(page, 'Lab')).toHaveCount(0)
  await page.getByText('More details').click()
  await expectAccessible(page)

  for (const tab of ['Med', 'Visit', 'Weight']) {
    await button(page, tab).click()
    await expect(button(page, tab)).toHaveAttribute('aria-pressed', 'true')
    await expectAccessible(page)
  }
  await button(page, 'Save weight').click()
  await expect(field(page, 'Weight in pounds')).toHaveAttribute('aria-invalid', 'true')
  await expectAccessible(page)

  await button(page, 'Vaccine').click()
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await button(page, 'Save vaccine').click()
  await expect(field(page, 'Vaccine')).toHaveAttribute('aria-invalid', 'true')
  await expectAccessible(page)
})

test('settings forms come back after signing in too', async ({ page, request }) => {
  const pet: Pet = await addPet(request)
  await page.goto(`/settings/pets/${pet.id}`)
  await field(page, 'Breed (optional)').fill('Shiba Inu')
  await page.route('**/api/pets/*', (route) => route.fulfill({ status: 401, json: {} }))
  await button(page, 'Save').click()
  await expect(button(page, 'Sign in again')).toBeVisible()
  await page.unroute('**/api/pets/*')
  await button(page, 'Sign in again').click()

  await expect(page).toHaveURL(`/settings/pets/${pet.id}`)
  await expect(field(page, 'Breed (optional)')).toHaveValue('Shiba Inu')
  await expect(field(page, 'Name')).toHaveValue('Takumi')
})

/** The + in the tab bar. */
const plus = (page: Page) => page.getByRole('link', { name: 'Add a record' })

/** Answers for `path` as `mode` says, which the test changes as it goes. */
async function control(page: Page, path: string) {
  const state = { mode: 'on' as 'on' | 'lose' | 'off' | 'expired' | 'hold', release: () => {} }
  const released = new Promise<void>((resolve) => (state.release = resolve))
  await page.route((url) => url.pathname === `/api/${path}`, async (route) => {
    if (state.mode === 'lose' && isPost(route)) {
      state.mode = 'off'
      await route.fetch()
      return route.abort()
    }
    if (state.mode === 'off') return route.abort()
    if (state.mode === 'expired') return route.fulfill({ status: 401, json: {} })
    if (state.mode === 'hold') await released
    return route.continue()
  })
  return state
}

test('there is no + during a save, and the saved date stays behind', async ({ page, request }) => {
  const { day } = await seed(request)
  const server = await control(page, 'weights')
  await page.goto('/add?type=weight')
  await field(page, 'Weight in pounds').fill('20')
  await field(page, 'Date').fill(shift(day, -40))
  await page.waitForLoadState('networkidle')
  server.mode = 'hold'
  await button(page, 'Save weight').click()
  await expect(button(page, 'Save weight')).toBeDisabled()
  await expect(plus(page)).toHaveCount(0)
  await expect(field(page, 'Weight in pounds')).toHaveValue('20')
  server.release()
  await expect(message(page)).toHaveText('Weight saved for Takumi')

  await plus(page).click()
  await expect(field(page, 'Given')).toHaveValue(day)
})

test('a form that is closed opens fresh', async ({ page, request }) => {
  const { day, enzo } = await seed(request)
  for (const address of ['/add', `/add?type=shot&pet=${enzo.id}`]) {
    await page.goto(address)
    await field(page, 'Clinic').fill('Elm Street')
    await field(page, 'Given').fill(shift(day, -40))
    await close(page).click()
    await plus(page).click()
    await expect(field(page, 'Clinic')).toHaveValue('')
    await expect(field(page, 'Given')).toHaveValue(day)
    await expect(button(page, 'Takumi')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await button(page, 'Weight').click()
    await expect(field(page, 'Date')).toHaveValue(day)
  }
})

test('going back during a save leaves nothing of it in the form gone back to', async ({ page, request }) => {
  const { day } = await seed(request)
  await page.goto('/add?type=weight')
  await expect(field(page, 'Date')).toHaveValue(day)
  await close(page).click()
  await plus(page).click()
  await field(page, 'Vaccine').selectOption('Bordetella')
  await field(page, 'Given').fill(shift(day, -40))
  const release = await holdPosts(page, 'care-events')
  const sent = nextPost(page)
  await button(page, 'Save vaccine').click()
  await sent
  await page.goBack()
  await expect(page).toHaveURL('/')
  await page.goBack()
  await expect(field(page, 'Date')).toHaveValue(day)
  await field(page, 'Weight in pounds').fill('20')
  release()
  await expect(message(page)).toHaveText('Bordetella saved for Takumi')
  await expect(field(page, 'Date')).toHaveValue(day)
  await button(page, 'Vaccine').click()
  await expect(field(page, 'Given')).toHaveValue(day)
  await button(page, 'Weight').click()
  await expect(field(page, 'Weight in pounds')).toHaveValue('20')
  await button(page, 'Save weight').click()
  await expect(message(page)).toHaveText('Weight saved for Takumi')
  expect(await list<Weight>(request, '/weights')).toMatchObject([{ weighed_on: day, weight_lb: 20 }])
})

for (const route of ['another tab', 'signing in again']) {
  test(`a lost answer is still not called unsaved after ${route}`, async ({ page, request }) => {
    const { shot } = await seed(request)
    await open(page, shot)
    await expect(chosen(page, 'Vaccine')).toHaveText('Bordetella')
    await page.waitForLoadState('networkidle')
    const server = await control(page, 'care-events')
    server.mode = 'lose'
    await button(page, 'Save vaccine').click()
    await expect(problem(page)).toHaveText(/^Couldn't confirm it saved/)

    if (route === 'another tab') {
      await button(page, 'Weight').click()
      server.mode = 'hold'
      await button(page, 'Vaccine').click()
      await field(page, 'Vaccine').selectOption('Bordetella')
    } else {
      server.mode = 'expired'
      await button(page, 'Save vaccine').click()
      await expect(button(page, 'Sign in again')).toBeVisible()
      server.mode = 'hold'
      await button(page, 'Sign in again').click()
      await expect(message(page)).toHaveText('We kept what you typed')
      await expect(chosen(page, 'Vaccine')).toHaveText('Bordetella')
    }
    await button(page, 'Save vaccine').click()
    await expect(button(page, 'Save vaccine')).toBeDisabled()
    await close(page).click()
    await expect(page).toHaveURL('/')
    // Until the form has gone, an answer is still the form's to show.
    await expect(close(page)).toHaveCount(0)
    server.release()
    await expect(message(page)).toHaveText("Couldn't confirm Bordetella for Takumi was saved")
    expect(await events(request)).toHaveLength(1)
  })
}

test('a refused shot after a lost one of another vaccine is simply not saved', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  await expect(chosen(page, 'Vaccine')).toHaveText('Bordetella')
  await loseAnswer(page, 'care-events')
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toHaveText(/^Couldn't confirm it saved/)

  await page.unroute('**/api/care-events')
  let release!: () => void
  const released = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/care-events', async (route) => {
    await released
    await route.fulfill({ status: 400, json: { detail: 'No' } })
  })
  await field(page, 'Vaccine').selectOption('Rabies')
  const sent = nextPost(page)
  await button(page, 'Save vaccine').click()
  await sent
  await close(page).click()
  await expect(page).toHaveURL('/')
  // Until the form has gone, an answer is still the form's to show.
  await expect(close(page)).toHaveCount(0)
  release()
  await expect(message(page)).toHaveText("Rabies for Takumi wasn't saved")
})

test('a lost new vaccine is found after another tab, and another name can follow', async ({ page, request }) => {
  await addPet(request)
  const server = await control(page, 'care-items')
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  server.mode = 'lose'
  await button(page, 'Add vaccine').click()
  await expect(problem(page)).toHaveText(
    "Couldn't confirm Lepto was added. Try again when you are back online.",
  )
  server.mode = 'on'
  await button(page, 'Weight').click()
  await button(page, 'Vaccine').click()
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await expect(field(page, 'Name')).toHaveValue('Lepto')

  // The same name with other details was added by the first try, and is in the list now.
  await field(page, 'This is the rabies vaccine').check()
  await button(page, 'Add vaccine').click()
  await expect(field(page, 'Name')).toHaveAccessibleDescription(
    'Lepto is already in the list. Choose it above.',
  )
  await expect(field(page, 'Vaccine').locator('option')).toHaveText(['Choose one', 'Lepto', ADD_NEW])

  // Another name is another vaccine.
  await field(page, 'This is the rabies vaccine').uncheck()
  await field(page, 'Name').fill('Lyme')
  await button(page, 'Add vaccine').click()
  await expect(message(page)).toHaveText('Added Lyme')
  await expect(field(page, 'Vaccine').locator('option')).toHaveText(['Choose one', 'Lepto', 'Lyme', ADD_NEW])
  expect((await items(request)).map(({ name }) => name)).toEqual(['Lepto', 'Lyme'])
})

test('a lost new vaccine is picked after another tab', async ({ page, request }) => {
  await addPet(request)
  const server = await control(page, 'care-items')
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  server.mode = 'lose'
  await button(page, 'Add vaccine').click()
  await expect(problem(page)).toBeVisible()
  server.mode = 'on'
  await button(page, 'Weight').click()
  await button(page, 'Vaccine').click()
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await button(page, 'Add vaccine').click()
  await expect(message(page)).toHaveText('Added Lepto')
  expect(await items(request)).toHaveLength(1)
})

test('reloading after a lost answer keeps the form, and says what was logged', async ({ page, request }) => {
  const { shot } = await seed(request)
  await open(page, shot)
  await loseAnswer(page, 'care-events')
  await field(page, 'Clinic').fill('Elm Street')
  await button(page, 'Save vaccine').click()
  await expect(problem(page)).toBeVisible()
  await page.reload()
  await expect(message(page)).toHaveText('We kept what you typed')
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
  await expect(page.getByText(/^Already logged/)).toBeVisible()
})

test('a lost new vaccine is not added again after the +', async ({ page, request }) => {
  await addPet(request)
  const server = await control(page, 'care-items')
  await page.goto('/add')
  const add = async () => {
    await field(page, 'Vaccine').selectOption(ADD_NEW)
    await field(page, 'Name').fill('Lepto')
    await button(page, 'Add vaccine').click()
  }
  await expect(field(page, 'Vaccine')).toBeVisible()
  server.mode = 'lose'
  await add()
  await expect(problem(page)).toBeVisible()
  server.mode = 'on'
  await close(page).click()
  await plus(page).click()
  await expect(problem(page)).toHaveCount(0)

  await add()
  await expect(field(page, 'Name')).toHaveAccessibleDescription(
    'Lepto is already in the list. Choose it above.',
  )
  await expect(field(page, 'Name')).toBeFocused()
  await field(page, 'Vaccine').selectOption('Lepto')
  expect(await items(request)).toHaveLength(1)
})

test('a vaccine that is there already is not added again', async ({ page, request }) => {
  const { takumi, enzo } = await seed(request)
  await addItem(request, { pet_id: takumi.id, name: 'Lyme', active: false })
  const before = (await items(request)).length
  await page.goto(`/add?type=shot&pet=${takumi.id}&item=new`)
  const name = field(page, 'Name')

  await name.fill('rabies ')
  await button(page, 'Add vaccine').click()
  await expect(name).toHaveAccessibleDescription('Rabies is already in the list. Choose it above.')
  await name.fill('lyme')
  await button(page, 'Add vaccine').click()
  await expect(name).toHaveAccessibleDescription(
    'Lyme is no longer tracked. You can track it again in Settings.',
  )
  expect(await items(request)).toHaveLength(before)

  // A med may have a shot's name, and another pet may have the same shot.
  await page.goto(`/add?type=med&pet=${takumi.id}&item=new`)
  await name.fill('Rabies')
  await button(page, 'Add med').click()
  await expect(message(page)).toHaveText('Added Rabies')
  await page.goto(`/add?type=shot&pet=${enzo.id}&item=new`)
  await name.fill('Rabies')
  await button(page, 'Add vaccine').click()
  await expect(message(page)).toHaveText('Added Rabies')
  expect(await items(request)).toHaveLength(before + 2)
})

test('the + starts on the right day in an app left open past midnight', async ({ page, request }) => {
  const { day, takumi } = await seed(request)
  await page.goto('/add')
  await expect(field(page, 'Given')).toHaveValue(day)
  await page.route('**/api/today', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), today: shift(day, 1) } })
  })
  await addItem(request, { pet_id: takumi.id, name: 'Lyme' })

  await close(page).click()
  await plus(page).click()

  await expect(field(page, 'Given')).toHaveValue(shift(day, 1))
  await expect(field(page, 'Vaccine').locator('option').filter({ hasText: 'Lyme' })).toHaveCount(1)
})

test('reloading keeps a half-filled form, also after picking another vaccine', async ({ page, request }) => {
  const { day, rabies } = await seed(request)
  await page.goto('/add')
  await field(page, 'Clinic').fill('Elm Street')
  await field(page, 'Given').fill(shift(day, -3))
  await field(page, 'Vaccine').selectOption('Rabies')
  await page.reload()

  await expect(message(page)).toHaveText('We kept what you typed')
  await expect(chosen(page, 'Vaccine')).toHaveText('Rabies')
  await expect(field(page, 'Clinic')).toHaveValue('Elm Street')
  await expect(field(page, 'Given')).toHaveValue(shift(day, -3))
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await events(request)).toMatchObject([
    { care_item_id: rabies.id, given_on: shift(day, -3), clinic: 'Elm Street' },
  ])
})

/** Does `work` after the page has looked at what is there, right before its save arrives. */
async function beforeSave(page: Page, path: string, work: () => Promise<unknown>) {
  let done = false
  await page.route(`**/api/${path}`, async (route) => {
    if (isPost(route) && !done) {
      done = true
      await work()
    }
    await route.continue()
  })
}

test('a dose the other person logs in the same moment is shown, not doubled', async ({ page, request }) => {
  const { day, med } = await seed(request)
  await beforeSave(page, 'care-events', () =>
    addEvent(request, { care_item_id: med.id, given_on: day }),
  )
  await open(page, med)
  await expect(field(page, 'Next due')).toHaveValue(/^\d{4}-/)
  await button(page, 'Save dose').click()

  await expect(problem(page)).toHaveText(
    'Something is already logged for that day. Save again to add another record.',
  )
  await expect(page.getByText(`Already logged for ${shortDay(day)} by`)).toBeVisible()
  expect(await events(request)).toHaveLength(1)

  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Chew saved for Takumi')
  expect(await events(request)).toHaveLength(2)
})

test('a vaccine the other person adds in the same moment is not added twice', async ({ page, request }) => {
  const pet = await addPet(request)
  await beforeSave(page, 'care-items', () => addItem(request, { pet_id: pet.id, name: 'lepto' }))
  await page.goto('/add')
  await field(page, 'Vaccine').selectOption(ADD_NEW)
  await field(page, 'Name').fill('Lepto')
  await button(page, 'Add vaccine').click()

  await expect(field(page, 'Name')).toHaveAccessibleDescription(
    'lepto is already in the list. Choose it above.',
  )
  expect(await items(request)).toHaveLength(1)
})

test('a dose logged here can be undone, also after a failed try', async ({ page, request }) => {
  const { med } = await seed(request)
  await open(page, med)
  await expect(field(page, 'Next due')).toHaveValue(/^\d{4}-/)
  await button(page, 'Save dose').click()
  await expect(message(page)).toHaveText('Chew saved for Takumi')
  await page.route('**/api/care-events/*', (route) => route.abort())
  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText(
    "Couldn't confirm the undo. Chew for Takumi may still be saved.",
  )

  await page.unroute('**/api/care-events/*')
  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: Chew for Takumi.')
  await expect(page.getByText('Nothing logged yet')).toBeVisible()
  expect(await events(request)).toEqual([])
})

test('a visit and a weight can be undone', async ({ page, request }) => {
  await seed(request)
  for (const [type, label, value, save, path] of [
    ['visit', 'Reason', 'Checkup', 'Save visit', '/visits'],
    ['weight', 'Weight in pounds', '20', 'Save weight', '/weights'],
  ]) {
    await page.goto(`/add?type=${type}`)
    await field(page, label).fill(value)
    await button(page, save).click()
    await button(page, 'Undo').click()
    await expect(message(page)).toContainText('Undone:')
    expect(await list(request, path)).toEqual([])
  }
})

test('dropdowns and dates are as tall as other fields, and stay in their columns', async ({ page, request }) => {
  await seed(request)
  await page.goto('/add')
  const clinic = (await field(page, 'Clinic').boundingBox())!
  for (const label of ['Vaccine', 'Given', 'Next due']) {
    const control = field(page, label)
    // Safari on iPhone sizes them its own way unless this is off. No other browser shows that.
    await expect(control).toHaveCSS('appearance', 'none')
    expect((await control.boundingBox())!.height).toBe(clinic.height)
  }
  // One row each, with the values lined up on the right.
  const given = (await field(page, 'Given').boundingBox())!
  const due = (await field(page, 'Next due').boundingBox())!
  expect(due.y).toBeGreaterThanOrEqual(given.y + given.height)
  for (const { x, width } of [given, due]) expect(x + width).toBeCloseTo(clinic.x + clinic.width, 0)
})

test('a date is shown in words, and as it is typed', async ({ page, request }) => {
  const { day } = await seed(request)
  await page.goto('/add')
  /** What is drawn in place of the control, or nothing while the control itself shows. */
  const words = (label: string) =>
    field(page, label).evaluate((input) => {
      const { content, visibility } = getComputedStyle(input.parentElement!, '::before')
      const isShown = visibility === 'visible' && getComputedStyle(input).opacity === '0'
      return isShown ? content.split('"')[1] : null
    })
  await expect.poll(() => words('Given')).toMatch(/^Today, [A-Z][a-z]{2} \d+$/)
  expect(await words('Next due')).toBe('Add date')
  await expect(field(page, 'Next due')).toHaveAccessibleName('Next due')

  // A tap goes to the control, and the words make way for it.
  await field(page, 'Next due').click()
  await expect(field(page, 'Next due')).toBeFocused()
  expect(await words('Next due')).toBeNull()
  // Only a part of it is entered. Hiding that would look as if nothing was.
  await page.keyboard.type('01')
  await field(page, 'Clinic').focus()
  expect(await words('Next due')).toBeNull()

  await field(page, 'Next due').focus()
  await page.keyboard.type('01022031')
  await field(page, 'Clinic').focus()
  await expect(field(page, 'Next due')).toHaveValue('2031-01-02')
  expect(await words('Next due')).toBe('Jan 2, 2031')

  await field(page, 'Next due').fill('')
  await field(page, 'Clinic').focus()
  expect(await words('Next due')).toBe('Add date')
  await expect(field(page, 'Given')).toHaveValue(day)
})

test('a date in words has room at every size', async ({ page, request }) => {
  await seed(request)
  await page.goto('/add')
  await field(page, 'Next due').fill('2031-12-30')
  await field(page, 'Clinic').focus()
  for (const [width, size] of [[390, 100], [320, 100], [390, 200], [320, 200]]) {
    await page.setViewportSize({ width, height: 844 })
    const [needs, has] = await field(page, 'Next due').evaluate((input, size) => {
      document.documentElement.style.fontSize = `${size}%`
      const row = input.parentElement!
      const copy = document.createElement('span')
      copy.textContent = row.dataset.date!
      copy.style.cssText = 'position: absolute; white-space: nowrap; font-weight: 600'
      row.append(copy)
      const { width } = copy.getBoundingClientRect()
      copy.remove()
      // The chevron takes 24px.
      return [width + 24, row.getBoundingClientRect().width]
    }, size)
    expect(needs, `at ${width}px, ${size}%`).toBeLessThanOrEqual(has)
  }
})

test('the title says what is logged, and Close leads back to where the form was opened', async ({ page, request }) => {
  const { day, enzo, med } = await seed(request)
  await addItem(request, { pet_id: enzo.id, name: 'Lepto', initial_next_due: shift(day, 90) })
  const title = page.getByRole('heading', { level: 1 })
  await page.goto(`/add?item=${med.id}`)
  await expect(title).toHaveText('Log a med')
  await expect(page).toHaveTitle('Log a med · Pet health')
  for (const [tab, text] of [
    ['Vaccine', 'Log a vaccine'],
    ['Visit', 'Log a visit'],
    ['Weight', 'Log a weight'],
  ]) {
    await button(page, tab).click()
    await expect(title).toHaveText(text)
  }
  await close(page).click()
  await expect(page).toHaveURL('/')

  // From a pet's page, also after picking something else and loading the page again.
  for (const way of ['Add a record', 'Add weight', /^Lepto/]) {
    await page.goto(`/pets/${enzo.id}`)
    await page.getByRole('link', { name: way }).click()
    await expect(page).toHaveURL(/\/add\?/)
    await button(page, 'Takumi').click()
    await button(page, 'Visit').click()
    await page.reload()
    await expect(title).toHaveText('Log a visit')
    await expect(button(page, 'Takumi')).toHaveAttribute('aria-pressed', 'true')
    await close(page).click()
    await expect(page).toHaveURL(`/pets/${enzo.id}`)
  }
})

test('a message on a form covers neither the way out nor the save button', async ({ page, request }) => {
  await seed(request)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/add?item=new')
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await field(page, 'Name').fill('Lepto')
  await button(page, 'Add vaccine').click()
  await expect(message(page)).toHaveText('Added Lepto')
  // Trial clicks fail if something else is on top.
  await button(page, 'Save vaccine').click({ trial: true })
  await expect(message(page)).toBeInViewport()
  await close(page).click({ trial: true })
  await expect(message(page)).toBeInViewport()
})

test('the pet is chosen by its face, and with one pet there is no choice', async ({ page, request }) => {
  const takumi = await addPet(request)
  await page.goto('/add')
  await expect(field(page, 'Given')).toBeVisible()
  const choice = page.getByRole('group', { name: 'Pet', exact: true })
  await expect(choice).toHaveCount(0)

  await addPet(request, { name: 'Enzo' })
  await addPet(request, { name: 'Momo' })
  await page.goto(`/add?pet=${takumi.id}`)
  await expect(choice.getByRole('button')).toHaveCount(3)
  for (const name of ['Enzo', 'Momo', 'Takumi']) {
    await button(page, name).click()
    await expect(choice.getByRole('button', { pressed: true })).toHaveCount(1)
    await expect(choice.getByRole('button', { pressed: true })).toHaveAccessibleName(name)
    // Not by color alone: only the chosen one has a ring around it.
    const ringed = await choice.locator('.disc').evaluateAll((discs) =>
      discs.filter((each) => getComputedStyle(each).boxShadow !== 'none').map((each) => each.getAttribute('data-pet')),
    )
    expect(ringed).toEqual([name])
  }
})

test('a visit asks for its notes before its paperwork', async ({ page, request }) => {
  await seed(request)
  await page.goto('/add?type=visit')
  const notes = (await field(page, 'Notes').boundingBox())!
  const reason = (await field(page, 'Reason').boundingBox())!
  const paperwork = (await page.getByRole('group', { name: 'Paperwork' }).boundingBox())!
  expect(notes.y).toBeGreaterThan(reason.y)
  expect(notes.y).toBeLessThan(paperwork.y)
  await expect(page.getByText('More details')).toHaveCount(0)
})

test('a new weight shows the last one, for the pet that is picked', async ({ page, request }) => {
  const { day, takumi, enzo } = await seed(request)
  await addWeight(request, { pet_id: takumi.id, weighed_on: shift(day, -9), weight_lb: 18.2 })
  await addWeight(request, { pet_id: takumi.id, weighed_on: shift(day, -9), weight_lb: 18.4 })
  const older = await addWeight(request, { pet_id: takumi.id, weighed_on: shift(day, -40), weight_lb: 17 })
  await page.goto('/add?type=weight')
  await expect(page.getByText(/^Last time: 18\.4 lb on /)).toBeVisible()
  await button(page, 'Enzo').click()
  await expect(page.getByText('No weights yet')).toBeVisible()
  await expect(page.getByText(/^Last time/)).toHaveCount(0)

  // It can't be told, so nothing is said.
  await page.route('**/api/weights?*', (route) => route.fulfill({ status: 500, json: {} }))
  await page.goto(`/add?type=weight&pet=${enzo.id}`)
  await expect(field(page, 'Weight in pounds')).toBeVisible()
  await expect(page.getByText(/^Last time|^No weights yet/)).toHaveCount(0)

  await page.goto(`/weights/${older.id}`)
  await expect(field(page, 'Weight in pounds')).toHaveValue('17')
  await expect(page.getByText(/^Last time|^No weights yet/)).toHaveCount(0)
})
