import type { Locator, Page } from '@playwright/test'

import { longDay } from '../src/dates.ts'
import type { CareItem, Pet } from '../src/types.ts'
import {
  addPet,
  addEvent,
  addItem,
  expect,
  expectAccessible,
  list,
  replace,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

const DARK = 'rgb(0, 0, 0)'

test.beforeEach(({ request }) => reset(request))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page | Locator, label: string) => page.getByLabel(label, { exact: true })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const tabBar = (page: Page) => page.getByRole('navigation', { name: 'Main' })

async function fillPet(page: Page, name: string): Promise<void> {
  await field(page, 'Name').fill(name)
  await field(page, 'Sex').selectOption('female')
  await field(page, 'Breed (optional)').fill('Shiba Inu')
}

/** A pet with a med that has every field filled in. */
async function seedMed(request: Parameters<typeof today>[0]) {
  const pet = await addPet(request)
  const day = await today(request)
  const item = await addItem(request, {
    pet_id: pet.id,
    kind: 'med',
    name: 'Heartworm',
    initial_next_due: shift(day, 10),
    repeat_every: 3,
    repeat_unit: 'month',
  })
  return { pet, item, day }
}

test('with no pets, every screen leads to setup', async ({ page }) => {
  for (const path of ['/', '/add', '/pets', '/settings', '/settings/pets/1', '/settings/items/1']) {
    await page.goto(path)
    await expect(page, path).toHaveURL('/setup')
    await expect(heading(page)).toHaveText('Add a pet')
  }
})

test('first run: a pet, a rabies shot and a monthly med', async ({ page, request }) => {
  const day = await today(request)
  await page.goto('/')
  await expect(page).toHaveURL('/setup')
  await fillPet(page, 'Takumi')
  await button(page, 'Add pet').click()

  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  await expect(heading(page)).toBeFocused()
  await field(page, 'Name').fill('Rabies')
  await page.getByLabel('This is the rabies vaccine').check()
  await field(page, 'Next due').fill(shift(day, 20))
  await button(page, 'Add vaccine').click()
  const added = page.getByRole('list', { name: 'Added so far' }).getByRole('listitem')
  await expect(added).toHaveCount(1)
  await expect(field(page, 'Name')).toHaveValue('')

  await page.getByRole('radio', { name: 'Med' }).check()
  await field(page, 'Name').fill('Heartworm chew')
  await field(page, 'Repeats every').fill('1')
  await field(page, 'Unit').selectOption('month')
  await field(page, 'Next due').fill(shift(day, 4))
  await button(page, 'Add med').click()
  await expect(added).toHaveCount(2)

  // Leaving halfway loses nothing: the same step comes back with what was saved.
  await page.reload()
  await expect(added).toHaveCount(2)

  await button(page, 'Done').click()
  await expect(page).toHaveURL('/')
  const coming = page.getByRole('region', { name: 'Next 30 days' }).getByRole('listitem')
  await expect(coming).toHaveCount(2)
  await expect(coming.nth(0)).toContainText('Heartworm chew')
  await expect(coming.nth(1)).toContainText('Rabies')
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    { kind: 'shot', name: 'Rabies', is_rabies: true, next_due: shift(day, 20), active: true },
    { kind: 'med', name: 'Heartworm chew', repeat_every: 1, repeat_unit: 'month', next_due: shift(day, 4) },
  ])
})

test('setup can add another pet', async ({ page, request }) => {
  await page.goto('/setup')
  await fillPet(page, 'Takumi')
  await button(page, 'Add pet').click()
  await button(page, 'Add another pet').click()

  await expect(heading(page)).toHaveText('Add a pet')
  await expect(heading(page)).toBeFocused()
  await expect(field(page, 'Name')).toHaveValue('')
  await fillPet(page, 'Enzo')
  await button(page, 'Add pet').click()

  await expect(heading(page)).toHaveText('Vaccines and meds for Enzo')
  expect(await list<Pet>(request, '/pets')).toMatchObject([{ name: 'Takumi' }, { name: 'Enzo' }])
})

test('setup has no tab bar, and a way out once there is a pet', async ({ page }) => {
  const filled = page.locator('main .button:not(.secondary, .quiet, .danger)')
  await page.goto('/setup')
  await fillPet(page, 'Takumi')
  await expect(tabBar(page)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Close' })).toHaveCount(0)
  await expect(filled).toHaveText(['Add pet'])
  await button(page, 'Add pet').click()

  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  await expect(tabBar(page)).toHaveCount(0)
  await expect(filled).toHaveText(['Add vaccine'])
  await button(page, 'Add another pet').click()

  await page.getByRole('link', { name: 'Close' }).click()
  await expect(page).toHaveURL('/')
  await expect(tabBar(page)).toBeVisible()
})

test('what was added so far says when it is due', async ({ page, request }) => {
  const { pet, day } = await seedMed(request)
  await addItem(request, { pet_id: pet.id, name: 'DHPP' })
  await page.goto(`/setup?pet=${pet.id}`)
  const added = page.getByRole('list', { name: 'Added so far' }).getByRole('listitem')
  await expect(added).toHaveText([`HeartwormDue ${longDay(shift(day, 10))}`, 'DHPPNo due date'])
  await expect(page.locator(':is(.card, .row-card) :is(.card, .row-card, .form-rows)')).toHaveCount(0)
  // The date is at the right edge of the card, where the drawing for Settings has the kind.
  const row = (await added.first().boundingBox())!
  const due = (await added.first().getByText(/^Due/).boundingBox())!
  expect(due.x + due.width).toBeCloseTo(row.x + row.width - 16, 0)
})

test('setup for a pet that is gone says so, and Done leads out', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/setup?pet=9999')
  await expect(page.getByRole('alert')).toContainText('That pet no longer exists')
  await button(page, 'Done').click()
  await expect(page).toHaveURL('/')
})

test('setup can be closed when it cannot tell whether there is a pet', async ({ page }) => {
  await page.route('**/api/pets', (route) => route.abort())
  await page.goto('/setup')
  await expect(page.getByRole('link', { name: 'Close' })).toBeVisible()
})

test('a blank pet name is pointed out, and the rest is kept', async ({ page }) => {
  await page.goto('/setup')
  await field(page, 'Sex').selectOption('female')
  await field(page, 'Breed (optional)').fill('Shiba Inu')
  await field(page, 'Birth date (if known)').fill('2025-03-04')
  await page.getByLabel('The birth date is a guess').check()
  await button(page, 'Add pet').click()

  const name = field(page, 'Name')
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveAccessibleDescription('Fill this in')
  await expect(page.getByRole('alert')).toHaveText('Fill this in')
  await expect(field(page, 'Sex')).toHaveValue('female')
  await expect(field(page, 'Breed (optional)')).toHaveValue('Shiba Inu')
  await expect(field(page, 'Birth date (if known)')).toHaveValue('2025-03-04')
  await expect(page.getByLabel('The birth date is a guess')).toBeChecked()
  await expectAccessible(page)

  await name.fill('T')
  await expect(name).not.toHaveAttribute('aria-invalid')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a date typed only partway is not saved as no date', async ({ page, request }) => {
  await page.goto('/setup')
  await fillPet(page, 'Takumi')
  await field(page, 'Birth date (if known)').focus()
  await page.keyboard.type('03')
  await button(page, 'Add pet').click()

  await expect(field(page, 'Birth date (if known)')).toHaveAccessibleDescription(
    'Finish the date, or clear it',
  )
  await expect(field(page, 'Birth date (if known)')).toBeFocused()
  expect(await list(request, '/pets')).toEqual([])
})

test('a repeat that is not a whole number is refused in plain words', async ({ page, request }) => {
  const { item } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  await field(page, 'Repeats every').fill('1.5')
  await button(page, 'Save').click()
  await expect(field(page, 'Repeats every')).toHaveAccessibleDescription('Enter a whole number')
  await expect(field(page, 'Repeats every')).toBeFocused()

  await field(page, 'Repeats every').fill('lots')
  await button(page, 'Save').click()
  await expect(field(page, 'Repeats every')).toHaveAccessibleDescription('Enter a number')
})

test('an error for a field that is not on the screen is still shown', async ({ page }) => {
  await page.goto('/setup')
  await page.route('**/api/pets', (route) =>
    route.request().method() !== 'POST'
      ? route.continue()
      : route.fulfill({
          status: 422,
          json: {
            detail: [
              { loc: ['body', 'pet_id'], msg: 'That pet no longer exists' },
              { loc: ['body', 'name'], msg: 'Fill this in' },
            ],
          },
        }),
  )
  await button(page, 'Add pet').click()

  await expect(field(page, 'Name')).toHaveAccessibleDescription('Fill this in')
  await expect(page.getByRole('alert').filter({ hasText: 'That pet no longer exists' })).toBeVisible()
  await expect(page.getByText('Request failed')).toHaveCount(0)
})

test('a lost request or expired session keeps what was typed', async ({ page }) => {
  await page.goto('/setup')
  await fillPet(page, 'Takumi')

  await page.route('**/api/pets', (route) => route.abort())
  await button(page, 'Add pet').click()
  const problem = page.getByRole('alert')
  await expect(problem).toHaveText("Can't reach the server. Check your connection.")
  await expect(problem).toBeFocused()
  await expect(field(page, 'Name')).toHaveValue('Takumi')
  await page.unroute('**/api/pets')

  await page.route('**/api/pets', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await button(page, 'Add pet').click()
  await expect(page.getByRole('region', { name: 'Your session has expired' })).toBeFocused()
  await expect(problem).toHaveCount(0)
  await expect(field(page, 'Name')).toHaveValue('Takumi')
  await expect(field(page, 'Breed (optional)')).toHaveValue('Shiba Inu')
  await expect(button(page, 'Add pet')).toBeEnabled()
})

test('a second tap while saving does nothing', async ({ page, request }) => {
  await page.goto('/setup')
  await fillPet(page, 'Takumi')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/pets', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })

  await button(page, 'Add pet').dblclick()
  await expect(button(page, 'Add pet')).toBeDisabled()
  release()

  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  expect(await list(request, '/pets')).toHaveLength(1)
})

test('settings edits a pet and adds another', async ({ page, request }) => {
  const pet = await addPet(request, { breed: 'Shiba Inu', birth_date: '2025-03-04' })
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Edit Takumi' }).click()

  await expect(heading(page)).toHaveText('Edit Takumi')
  await expect(field(page, 'Breed (optional)')).toHaveValue('Shiba Inu')
  await field(page, 'Breed (optional)').fill('Mixed')
  await button(page, 'Save').click()

  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('status')).toHaveText('Saved Takumi')
  expect(await list<Pet>(request, '/pets')).toMatchObject([
    { id: pet.id, name: 'Takumi', breed: 'Mixed', birth_date: '2025-03-04' },
  ])

  await button(page, 'Add a pet').click()
  await expect(field(page, 'Name')).toBeFocused()
  await fillPet(page, 'Enzo')
  await button(page, 'Add pet').click()
  await expect(page.getByRole('link', { name: 'Edit Enzo' })).toBeVisible()
  await expect(button(page, 'Add a pet')).toBeFocused()

  await button(page, 'Add a vaccine or med for Enzo').click()
  await field(page, 'Name').fill('DHPP')
  await button(page, 'Add vaccine').click()
  await expect(page.getByRole('link', { name: /DHPP/ })).toBeVisible()
  await expect(button(page, 'Add a vaccine or med for Enzo')).toBeFocused()
})

test('each pet has one card, and a row says what it is', async ({ page, request }) => {
  const { pet, item } = await seedMed(request)
  await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
  await addItem(request, { pet_id: pet.id, kind: 'med', name: 'Ear drops' })
  await addPet(request, { name: 'Enzo' })
  await page.goto('/settings')

  const takumi = page.getByRole('region', { name: 'Takumi' })
  for (const [name, about] of [
    ['Heartworm', ' Every 3 months'],
    // Most are vaccines, so those say nothing.
    ['Rabies', ''],
    ['Ear drops', ' Med'],
  ]) {
    const row = takumi.getByRole('link', { name: name + about, exact: true })
    expect((await row.boundingBox())!.height, name).toBeGreaterThanOrEqual(52)
  }
  // A pet with nothing yet has only the way to add something.
  const enzo = page.getByRole('region', { name: 'Enzo' })
  await expect(enzo.getByRole('listitem')).toHaveCount(0)
  const add = button(page, 'Add a vaccine or med for Enzo')
  await expect(add).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(50)

  // The whole row is the link, up to the edges of the card.
  const row = takumi.getByRole('link', { name: /Heartworm/ })
  expect((await row.boundingBox())!.width).toBe(350)
  await row.click({ position: { x: 345, y: 26 } })
  await expect(page).toHaveURL(`/settings/items/${item.id}`)
})

test('Settings leads back to Today, and has the tab bar with no tab chosen', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/settings')
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link')).toHaveCount(4)
  await expect(page.locator('[aria-current]')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to Today' }).click()
  await expect(page).toHaveURL('/')
})

test('an open form is under the card and not in it, and leaves the other pet alone', async ({ page, request }) => {
  await seedMed(request)
  const enzo = await addPet(request, { name: 'Enzo' })
  await addItem(request, { pet_id: enzo.id, name: 'Lepto' })
  await page.goto('/settings')
  const other = page.getByRole('region', { name: 'Takumi' })
  const { height } = (await other.boundingBox())!

  await button(page, 'Add a vaccine or med for Enzo').click()
  await button(page, 'Add a pet').click()
  await expect(field(page, 'Breed (optional)')).toBeVisible()
  expect((await other.boundingBox())!.height).toBe(height)
  await expect(page.locator(':is(.card, .row-card, .form-rows) :is(.card, .row-card, .form-rows)')).toHaveCount(0)
  const list = await page.getByRole('region', { name: 'Enzo' }).getByRole('list').boundingBox()
  const kind = await page.getByRole('group', { name: 'Kind', exact: true }).boundingBox()
  expect(kind!.y).toBeGreaterThan(list!.y + list!.height)

  await page.getByRole('region', { name: 'Enzo' }).getByRole('button', { name: 'Cancel' }).click()
  await expect(button(page, 'Add a vaccine or med for Enzo')).toBeFocused()
})

test('the parts of the theme are on one line', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/settings')
  const label = page.locator('label', { hasText: 'Same as phone' })
  expect((await label.boundingBox())!.height).toBe(44)
})

test('the theme can be changed while the rest cannot be loaded', async ({ page, request }) => {
  await addPet(request)
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/settings')
  await expect(button(page, 'Try again')).toBeVisible()
  await page.getByRole('radio', { name: 'Dark' }).check()
  await expect(page.locator('body')).toHaveCSS('background-color', DARK)
})

test('editing a name keeps the other fields, as they are now', async ({ page, request }) => {
  const { item, day } = await seedMed(request)
  await page.goto('/settings')
  const link = page.getByRole('link', { name: /Heartworm/ })
  await expect(link).toBeVisible()

  // The other person changes it after this list was loaded.
  await replace(request, `/care-items/${item.id}`, {
    name: 'Heartworm',
    initial_next_due: shift(day, 12),
    repeat_every: 2,
    repeat_unit: 'week',
    is_rabies: false,
    active: true,
  })
  await link.click()
  await field(page, 'Name').fill('Heartworm chew')
  await button(page, 'Save').click()

  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('link', { name: /Heartworm chew/ })).toBeVisible()
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    {
      name: 'Heartworm chew',
      initial_next_due: shift(day, 12),
      repeat_every: 2,
      repeat_unit: 'week',
      active: true,
    },
  ])
})

test('an item with records is stopped before it can be deleted', async ({ page, request }) => {
  const { item, day } = await seedMed(request)
  const event = await addEvent(request, { care_item_id: item.id, given_on: day })
  await page.goto(`/settings/items/${item.id}`)

  await expect(page.getByText('The due date comes from the latest record')).toBeVisible()
  await expect(page.getByRole('link', { name: 'latest record' })).toHaveAttribute(
    'href',
    `/events/${event.id}`,
  )
  await expect(page.getByLabel('Next due')).toHaveCount(0)
  await expect(button(page, 'Delete')).toHaveCount(0)
  await expectAccessible(page)
  await page.getByRole('link', { name: 'latest record' }).click()
  await expect(page.getByLabel('Given')).toHaveValue(day)
  await page.goBack()

  await button(page, 'Stop tracking').click()
  await expect(page).toHaveURL('/settings')
  const stopped = page.getByRole('region', { name: 'Not tracked' })
  await expect(stopped.getByRole('link', { name: /Heartworm/ })).toBeVisible()
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    { active: false, initial_next_due: shift(day, 10), repeat_every: 3 },
  ])
  await expectAccessible(page)

  await stopped.getByRole('button', { name: 'Track again' }).click()
  await expect(stopped).toHaveCount(0)
  await expect(page.getByRole('link', { name: /Heartworm/ })).toBeFocused()
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    { active: true, initial_next_due: shift(day, 10), repeat_every: 3 },
  ])
})

test('deleting a never-given item asks first', async ({ page, request }) => {
  const { item } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  await expect(button(page, 'Stop tracking')).toHaveCount(0)

  await button(page, 'Delete').click()
  const dialog = page.getByRole('dialog', { name: 'Delete Heartworm?' })
  await expect(dialog).toContainText('Nothing was logged for it, so no records go with it.')
  await expectAccessible(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(button(page, 'Delete')).toBeFocused()

  await button(page, 'Delete').click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(button(page, 'Delete')).toBeFocused()
  expect(await list(request, '/care-items')).toHaveLength(1)

  await button(page, 'Delete').click()
  await dialog.getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('status')).toHaveText('Deleted Heartworm')
  expect(await list(request, '/care-items')).toEqual([])
})

test('the edit screens have a way back and no tab bar', async ({ page, request }) => {
  const { pet, item } = await seedMed(request)
  for (const path of [`/settings/pets/${pet.id}`, `/settings/items/${item.id}`]) {
    await page.goto(path)
    const save = button(page, 'Save')
    await expect(save).toBeVisible()
    await expect(tabBar(page)).toHaveCount(0)
    // At the bottom of the screen, with room only for what is under it.
    const { y, height } = (await save.boundingBox())!
    expect(844 - y - height, path).toBeLessThan(100)
    expect(y + height, path).toBeLessThanOrEqual(844)
    await page.getByRole('link', { name: 'Back to Settings' }).click()
    await expect(page).toHaveURL('/settings')
    await expect(tabBar(page)).toBeVisible()
  }
  for (const path of ['/settings/pets/9999', '/settings/items/9999']) {
    await page.goto(path)
    await expect(page.getByRole('alert')).toBeVisible()
    await page.getByRole('link', { name: 'Back to Settings' }).click()
    await expect(page).toHaveURL('/settings')
  }
})

test('an item says whose it is, and saves without knowing', async ({ page, request }) => {
  const names = ['Takumi', 'Enzo']
  const items: CareItem[] = []
  for (const name of names) {
    const pet = await addPet(request, { name })
    items.push(await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true }))
  }
  for (const [index, name] of names.entries()) {
    await page.goto(`/settings/items/${items[index].id}`)
    await expect(heading(page)).toHaveText('Edit Rabies')
    await expect(page.getByText(`For ${name}`, { exact: true })).toBeVisible()
  }

  await page.route('**/api/pets', (route) => route.abort())
  await page.goto(`/settings/items/${items[0].id}`)
  await field(page, 'Name').fill('Rabies 3-year')
  await expect(page.getByText(/^For /)).toHaveCount(0)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await button(page, 'Save').click()
  await expect(page).toHaveURL('/settings')
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    { name: 'Rabies 3-year' },
    { name: 'Rabies' },
  ])
})

test('Delete is red text and Stop tracking teal, both under Save', async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  const { item, day } = await seedMed(request)
  for (const [name, color] of [
    ['Delete', 'rgb(163, 32, 15)'],
    ['Stop tracking', 'rgb(11, 91, 87)'],
  ]) {
    if (name === 'Stop tracking') await addEvent(request, { care_item_id: item.id, given_on: day })
    await page.goto(`/settings/items/${item.id}`)
    const action = button(page, name)
    await expect(action).toHaveCSS('color', color)
    await expect(action).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    const save = (await button(page, 'Save').boundingBox())!
    expect((await action.boundingBox())!.y).toBeGreaterThanOrEqual(save.y + save.height)
  }
})

test('Date needed leads to Next due, in view and ready to type in', async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  const pet = await addPet(request)
  await addItem(request, { pet_id: pet.id, name: 'Lepto' })
  await page.goto('/')
  await page.getByRole('link', { name: /date/i }).first().click()
  await expect(field(page, 'Next due')).toBeFocused()
  await expect(field(page, 'Next due')).toBeInViewport({ ratio: 1 })
})

test('a refused delete says why and offers to stop tracking', async ({ page, request }) => {
  const { item, day } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  await expect(button(page, 'Delete')).toBeVisible()
  await field(page, 'Name').fill('Heartworm chew')
  // The other person logs it while this screen is open.
  await addEvent(request, { care_item_id: item.id, given_on: day })

  await button(page, 'Delete').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click()

  await expect(page.getByRole('alert')).toHaveText(
    'This item has been logged. Stop tracking it first.',
  )
  await expect(button(page, 'Stop tracking')).toBeVisible()
  await expect(button(page, 'Delete')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'latest record' })).toBeVisible()
  await expect(field(page, 'Name')).toHaveValue('Heartworm chew')
})

test('stopping asks first when there are unsaved edits', async ({ page, request }) => {
  const { item, day } = await seedMed(request)
  await addEvent(request, { care_item_id: item.id, given_on: day })
  await page.goto(`/settings/items/${item.id}`)
  await field(page, 'Name').fill('Heartworm chew')

  await button(page, 'Stop tracking').click()
  const dialog = page.getByRole('dialog', { name: 'Stop tracking without saving your changes?' })
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await expect(dialog).toHaveCount(0)
  await expect(button(page, 'Stop tracking')).toBeFocused()
  await expect(field(page, 'Name')).toHaveValue('Heartworm chew')
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([{ active: true }])

  await button(page, 'Stop tracking').click()
  await dialog.getByRole('button', { name: 'Stop tracking' }).click()

  await expect(page).toHaveURL('/settings')
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    { name: 'Heartworm', active: false },
  ])
})

/** Where an item is added with everything about it. `open` leaves its form showing. */
const FULL_FORMS = [
  { path: '/setup', open: (page: Page, pet: Pet) => page.goto(`/setup?pet=${pet.id}`) },
  {
    path: '/settings',
    async open(page: Page) {
      await page.goto('/settings')
      await button(page, 'Add a vaccine or med for Takumi').click()
    },
  },
]

for (const { path, open } of FULL_FORMS) {
  test(`a vaccine given before the app is added on ${path} with its record`, async ({ page, request }) => {
    const day = await today(request)
    const pet = await addPet(request)
    await open(page, pet)
    await expect(field(page, 'Last given')).toHaveAccessibleDescription(
      'Leave Last given blank if it was never given.',
    )
    await field(page, 'Name').fill('Leptospirosis')
    await field(page, 'Last given').fill(shift(day, -148))
    await field(page, 'Next due').fill(shift(day, 217))
    await button(page, 'Add vaccine').click()
    await expect(page.getByRole('status')).toHaveText('Added Leptospirosis')

    expect(await list(request, '/care-events')).toMatchObject([
      { given_on: shift(day, -148), next_due_as_printed: shift(day, 217) },
    ])
    await page.goto(`/pets/${pet.id}`)
    await expect(page.getByRole('region', { name: 'Vaccines' }).getByRole('listitem')).toHaveText(
      /^Leptospirosis Until /,
    )
    await expect(page.getByRole('region', { name: 'History' })).toContainText('Leptospirosis')
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Takumi, 1 of 1 current' })).toBeVisible()
  })

  test(`wrong dates are explained at their fields on ${path}`, async ({ page, request }) => {
    const day = await today(request)
    await open(page, await addPet(request))
    const given = field(page, 'Last given')
    const due = field(page, 'Next due')
    await field(page, 'Name').fill('Lepto')

    await given.fill(shift(day, 1))
    await button(page, 'Add vaccine').click()
    await expect(given).toBeFocused()
    await expect(given).toHaveAccessibleDescription(/Enter a date from .* to /)

    await given.fill(day)
    await due.fill(day)
    await button(page, 'Add vaccine').click()
    await expect(due).toBeFocused()
    await expect(due).toHaveAccessibleDescription(/Must be after the date it was last given/)
    await expect(page.getByRole('alert')).toHaveCount(1)

    // It is about both dates, so either can put it right.
    await given.fill(shift(day, -300))
    await expect(page.getByRole('alert')).toHaveCount(0)
    await button(page, 'Add vaccine').click()
    await expect(page.getByRole('status')).toHaveText('Added Lepto')
    expect(await list(request, '/care-events')).toHaveLength(1)
  })

  test(`a lost answer on ${path} adds one item and one record`, async ({ page, request }) => {
    const day = await today(request)
    const pet = await addPet(request)
    const { restore } = await loseAnswer(page, 'care-items', true)
    await open(page, pet)
    await field(page, 'Name').fill('Lepto')
    await field(page, 'Last given').fill(shift(day, -148))
    await field(page, 'Next due').fill(shift(day, 217))
    await button(page, 'Add vaccine').click()
    await expect(page.locator('[data-problem]')).toHaveText(/^Couldn't confirm Lepto was added/)
    restore()

    // Another date is not what was saved, so it can't count as added.
    await field(page, 'Last given').fill(shift(day, -140))
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveAccessibleDescription(/^Lepto is already in the list/)
    await field(page, 'Last given').fill('')
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveAccessibleDescription(/^Lepto is already in the list/)

    await field(page, 'Last given').fill(shift(day, -148))
    await button(page, 'Add vaccine').click()
    await expect(page.getByRole('status')).toHaveText('Added Lepto')
    expect(await list(request, '/care-items')).toHaveLength(1)
    expect(await list(request, '/care-events')).toHaveLength(1)
  })

  test(`last given comes back on ${path} after signing in`, async ({ page, request }) => {
    const day = await today(request)
    await open(page, await addPet(request))
    await field(page, 'Last given').fill(shift(day, -148))
    await page.route('**/api/care-items*', (route) => route.fulfill({ status: 401, json: {} }))
    await button(page, 'Add vaccine').click()
    await expect(button(page, 'Sign in again')).toBeVisible()
    await page.unrouteAll()
    await button(page, 'Sign in again').click()

    await expect(page.getByRole('status')).toHaveText('We kept what you typed')
    await expect(field(page, 'Last given')).toHaveValue(shift(day, -148))
  })
}

test('a repeating med with no due date gets none filled in', async ({ page, request }) => {
  const day = await today(request)
  const pet = await addPet(request)
  await page.goto(`/setup?pet=${pet.id}`)
  await page.getByRole('radio', { name: 'Med' }).check()
  await field(page, 'Name').fill('Chew')
  await field(page, 'Repeats every').fill('1')
  await field(page, 'Unit').selectOption('month')
  await field(page, 'Last given').fill(shift(day, -10))
  await expect(field(page, 'Next due')).toHaveValue('')
  await button(page, 'Add med').click()
  await expect(page.getByRole('status')).toHaveText('Added Chew')

  await page.goto(`/pets/${pet.id}`)
  await expect(page.getByRole('link', { name: 'Date needed, add it for Chew' })).toBeVisible()
})

test('an item that is there already is not asked when it was last given', async ({ page, request }) => {
  const { item } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  await expect(field(page, 'Next due')).toBeVisible()
  await expect(field(page, 'Last given')).toHaveCount(0)
})

/** Setup for a new pet, with its shots and meds still to add. */
async function startItems(page: Page, request: Parameters<typeof today>[0]): Promise<Pet> {
  const pet = await addPet(request)
  await page.goto(`/setup?pet=${pet.id}`)
  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  return pet
}

for (const leave of ['Done', 'Add another pet']) {
  const after = (page: Page) =>
    leave === 'Done'
      ? expect(page).toHaveURL('/')
      : expect(heading(page)).toHaveText('Add a pet')

  test(`${leave} asks before dropping a shot that was typed`, async ({ page, request }) => {
    const pet = await startItems(page, request)
    const day = await today(request)
    await field(page, 'Name').fill('Rabies')
    await page.getByLabel('This is the rabies vaccine').check()
    await field(page, 'Next due').fill(shift(day, 20))

    await button(page, leave).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without adding Rabies?' })
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(`/setup?pet=${pet.id}`)
    await expect(button(page, leave)).toBeFocused()
    await expect(field(page, 'Name')).toHaveValue('Rabies')
    await expect(page.getByLabel('This is the rabies vaccine')).toBeChecked()
    await expect(field(page, 'Next due')).toHaveValue(shift(day, 20))

    await button(page, leave).click()
    await dialog.getByRole('button', { name: 'Leave' }).click()

    await after(page)
    expect(await list(request, '/care-items')).toEqual([])
  })

  test(`${leave} asks about a shot with no name yet`, async ({ page, request }) => {
    await startItems(page, request)
    await field(page, 'Next due').focus()
    await page.keyboard.type('03')

    await button(page, leave).click()

    await expect(
      page.getByRole('dialog', { name: 'Leave without adding this vaccine or med?' }),
    ).toBeVisible()
  })

  for (const [how, type] of [
    ['typed', (page: Page) => field(page, 'Last given').fill('2025-08-02')],
    ['half typed', (page: Page) => field(page, 'Last given').pressSequentially('03')],
  ] as const) {
    test(`${leave} asks before dropping a ${how} last given date`, async ({ page, request }) => {
      await startItems(page, request)
      await type(page)

      await button(page, leave).click()

      await expect(
        page.getByRole('dialog', { name: 'Leave without adding this vaccine or med?' }),
      ).toBeVisible()
    })
  }

  test(`${leave} leaves an untouched form at once`, async ({ page, request }) => {
    await startItems(page, request)
    // Choosing a kind, or typing and taking it back, leaves nothing to lose.
    await page.getByRole('radio', { name: 'Med' }).check()
    await field(page, 'Name').fill('Chew')
    await field(page, 'Name').fill('')

    await button(page, leave).click()

    await after(page)
  })

  test(`${leave} leaves at once after the shot is added`, async ({ page, request }) => {
    await startItems(page, request)
    await field(page, 'Name').fill('Rabies')
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveValue('')

    await button(page, leave).click()

    await after(page)
  })
}

for (const [open, save] of [
  ['Add a pet', 'Add pet'],
  ['Add a vaccine or med for Takumi', 'Add vaccine'],
]) {
  test(`${open}: Cancel waits while saving`, async ({ page, request }) => {
    await addPet(request)
    await page.goto('/settings')
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route(/\/api\/(pets|care-items)$/, async (route) => {
      if (route.request().method() === 'POST') await held
      await route.continue()
    })
    await button(page, open).click()
    await field(page, 'Name').fill('Rex')
    if (save === 'Add pet') await fillPet(page, 'Rex')

    await button(page, save).click()

    await expect(button(page, 'Cancel')).toBeDisabled()
    release()
    await expect(button(page, open)).toBeFocused()
  })
}

test('changing either repeat field clears the errors on both', async ({ page, request }) => {
  const { item } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  const every = field(page, 'Repeats every')
  const unit = field(page, 'Unit')

  await unit.selectOption('')
  await button(page, 'Save').click()
  await expect(unit).toHaveAttribute('aria-invalid', 'true')
  await every.fill('')
  await expect(unit).not.toHaveAttribute('aria-invalid')
  await expect(page.getByRole('alert')).toHaveCount(0)

  await unit.selectOption('month')
  await button(page, 'Save').click()
  await expect(every).toHaveAttribute('aria-invalid', 'true')
  await unit.selectOption('')
  await expect(every).not.toHaveAttribute('aria-invalid')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('changing the kind clears the repeat errors', async ({ page, request }) => {
  await startItems(page, request)
  await page.getByRole('radio', { name: 'Med' }).check()
  await field(page, 'Name').fill('Chew')
  await field(page, 'Repeats every').fill('1')
  await button(page, 'Add med').click()
  await expect(field(page, 'Unit')).toHaveAttribute('aria-invalid', 'true')

  await page.getByRole('radio', { name: 'Vaccine' }).check()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Med' }).check()
  await expect(field(page, 'Unit')).not.toHaveAttribute('aria-invalid')
})

test('choosing Dark applies at once and survives a reload', async ({ page, request }) => {
  await addPet(request)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/settings')
  const theme = page.getByRole('group', { name: 'Theme' })
  await expect(theme.getByRole('radio', { name: 'Same as phone' })).toBeChecked()

  await theme.getByRole('radio', { name: 'Dark' }).check()
  await expect(page.locator('body')).toHaveCSS('background-color', DARK)

  await page.reload()
  await expect(page.locator('body')).toHaveCSS('background-color', DARK)
  await expect(theme.getByRole('radio', { name: 'Dark' })).toBeChecked()
})

test('every route is accessible', async ({ page, request }) => {
  await page.goto('/setup')
  await expect(heading(page)).toHaveText('Add a pet')
  await expectAccessible(page)

  const { pet, item } = await seedMed(request)
  const other = await addPet(request, { name: 'Enzo' })
  const rex = await addPet(request, { name: 'Rex' })
  await addItem(request, { pet_id: other.id, name: 'Rabies', is_rabies: true })
  await addItem(request, { pet_id: rex.id, name: 'Old shot', active: false })

  await page.goto(`/setup?pet=${pet.id}`)
  await expect(page.getByRole('list', { name: 'Added so far' })).toBeVisible()
  await expectAccessible(page)

  await page.goto('/settings')
  await page.getByRole('button', { name: /^Rex / }).click()
  await expect(page.getByRole('link', { name: 'Edit Rex' })).toBeVisible()
  await button(page, 'Add a pet').click()
  await expectAccessible(page)

  await page.goto(`/settings/pets/${pet.id}`)
  await expect(field(page, 'Breed (optional)')).toBeVisible()
  await expectAccessible(page)

  await page.goto(`/settings/items/${item.id}`)
  await field(page, 'Name').fill('')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText('Fill this in')
  await expectAccessible(page)
})

/**
 * Lets the next post to `path` reach the server, and loses its answer. Until `restore` is
 * called, nothing can be read from there either if `readsToo`.
 */
async function loseAnswer(page: Page, path: string, readsToo = false) {
  let lost = false
  const matches = (url: URL) => url.pathname === `/api/${path}`
  await page.route(matches, async (route) => {
    if (route.request().method() !== 'POST') {
      return lost && readsToo ? route.abort() : route.continue()
    }
    if (lost) return route.continue()
    lost = true
    await route.fetch()
    await route.abort()
  })
  return { restore: () => (readsToo = false) }
}

test('a pet whose answer is lost is found, not added twice', async ({ page, request }) => {
  await loseAnswer(page, 'pets')
  await page.goto('/setup')
  await fillPet(page, ' Takumi ')
  await button(page, 'Add pet').click()
  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  expect(await list(request, '/pets')).toHaveLength(1)
})

test('a pet that cannot be looked for yet is looked for before a retry', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  const { restore } = await loseAnswer(page, 'pets', true)
  await page.goto('/settings')
  await button(page, 'Add a pet').click()
  await fillPet(page, 'Takumi')
  await button(page, 'Add pet').click()
  const problem = page.locator('[data-problem]')
  const unsure = "Couldn't confirm Takumi was added. Try again when you are back online."
  await expect(problem).toHaveText(unsure)
  await button(page, 'Add pet').click()
  await expect(problem).toHaveText(unsure)

  restore()
  await button(page, 'Add pet').click()
  await expect(page.getByRole('status')).toHaveText('Added Takumi')
  await expect(page.getByRole('heading', { name: 'Takumi' })).toBeVisible()
  expect(await list(request, '/pets')).toHaveLength(2)
})

test('a pet tried again under another name is another pet', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  const { restore } = await loseAnswer(page, 'pets', true)
  await page.goto('/settings')
  await button(page, 'Add a pet').click()
  await fillPet(page, 'Takummi')
  await button(page, 'Add pet').click()
  await expect(page.locator('[data-problem]')).toBeVisible()
  restore()
  await field(page, 'Name').fill('Takumi')
  await button(page, 'Add pet').click()
  await expect(page.getByRole('status')).toHaveText('Added Takumi')
  // The first one is shown, so that it can be put right.
  await expect(page.getByRole('heading', { name: 'Takummi' })).toBeVisible()
  expect(await list(request, '/pets')).toHaveLength(3)
})

for (const path of ['/setup', '/settings']) {
  test(`an item whose answer is lost on ${path} is found, not added twice`, async ({ page, request }) => {
    const pet = await addPet(request)
    // A shot by that name is not the med just added.
    await addItem(request, { pet_id: pet.id, name: 'Chew' })
    await loseAnswer(page, 'care-items')
    await page.goto(path === '/setup' ? `/setup?pet=${pet.id}` : path)
    if (path === '/settings') await button(page, 'Add a vaccine or med for Takumi').click()
    await page.getByRole('radio', { name: 'Med' }).check()
    await field(page, 'Name').fill('Chew')
    await field(page, 'Repeats every').fill('1')
    await field(page, 'Unit').selectOption('month')
    await button(page, 'Add med').click()

    await expect(page.getByRole('status')).toHaveText('Added Chew')
    expect(await list<CareItem>(request, '/care-items')).toMatchObject([
      { kind: 'shot' },
      { kind: 'med', repeat_every: 1, repeat_unit: 'month' },
    ])
  })
}

test('a save that never arrived can simply be tried again', async ({ page, request }) => {
  await page.goto('/setup')
  await fillPet(page, 'Takumi')
  await page.route('**/api/pets', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  )
  await button(page, 'Add pet').click()
  await expect(page.locator('[data-problem]')).toHaveText(
    "Couldn't confirm Takumi was added, but it isn't saved so far. Try again.",
  )
  await page.unroute('**/api/pets')
  await button(page, 'Add pet').click()
  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  expect(await list(request, '/pets')).toHaveLength(1)
})

for (const [open, save, path] of [
  ['Add a pet', 'Add pet', 'pets'],
  ['Add a vaccine or med for Takumi', 'Add vaccine', 'care-items'],
]) {
  test(`${open}: comes back open after signing in`, async ({ page, request }) => {
    await addPet(request)
    await page.goto('/settings')
    await button(page, open).click()
    await field(page, 'Name').fill('Half typed')
    await page.route(`**/api/${path}`, (route) =>
      route.request().method() === 'POST' ? route.fulfill({ status: 401, json: {} }) : route.continue(),
    )
    await button(page, save).click()
    await button(page, 'Sign in again').click()

    await expect(field(page, 'Name')).toHaveValue('Half typed')
    await expect(page.getByRole('status')).toHaveText('We kept what you typed')
    await button(page, 'Cancel').click()
    await button(page, open).click()
    await expect(field(page, 'Name')).toHaveValue('')
  })
}

test('nothing else can be pressed while a shot or med is saving', async ({ page, request }) => {
  const { pet, item, day } = await seedMed(request)
  let release = () => {}
  const hold = async () => {
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/api/care-items**', async (route) => {
      if (route.request().method() !== 'GET') await held
      await route.continue()
    })
    await page.route('**/api/care-items/*', async (route) => {
      if (route.request().method() !== 'GET') await held
      await route.continue()
    })
  }

  await hold()
  await page.goto(`/setup?pet=${pet.id}`)
  await field(page, 'Name').fill('Rabies')
  await button(page, 'Add vaccine').click()
  await expect(button(page, 'Done')).toBeDisabled()
  await expect(button(page, 'Add another pet')).toBeDisabled()
  release()
  await expect(page.getByRole('status')).toHaveText('Added Rabies')
  await expect(button(page, 'Done')).toBeEnabled()

  for (const label of ['Delete', 'Stop tracking']) {
    await page.unrouteAll()
    await hold()
    if (label === 'Stop tracking') await addEvent(request, { care_item_id: item.id, given_on: day })
    await page.goto(`/settings/items/${item.id}`)
    await expect(button(page, label)).toBeEnabled()
    await button(page, 'Save').click()
    await expect(button(page, label)).toBeDisabled()
    release()
    await expect(page).toHaveURL('/settings')
  }
})

test('a lost pet is still found after signing in again', async ({ page, request }) => {
  let mode = 'lose'
  await page.route('**/api/pets', async (route) => {
    if (mode === 'lose' && route.request().method() === 'POST') {
      mode = 'off'
      await route.fetch()
      return route.abort()
    }
    if (mode === 'off') return route.abort()
    if (mode === 'expired') return route.fulfill({ status: 401, json: {} })
    return route.continue()
  })
  await page.goto('/setup')
  await fillPet(page, 'Takumi')
  await button(page, 'Add pet').click()
  await expect(page.locator('[data-problem]')).toHaveText(/^Couldn't confirm Takumi was added/)
  mode = 'expired'
  await button(page, 'Add pet').click()
  await button(page, 'Sign in again').click()
  mode = 'on'

  await expect(page.getByRole('status')).toHaveText('We kept what you typed')
  await button(page, 'Add pet').click()
  await expect(heading(page)).toHaveText('Vaccines and meds for Takumi')
  expect(await list(request, '/pets')).toHaveLength(1)
})

test('signing in again in the middle of a save does not add the pet twice', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  await page.goto('/settings')
  await button(page, 'Add a pet').click()
  await fillPet(page, 'Takumi')
  // The save arrives, but is never answered. Meanwhile something else finds the session expired.
  let arrived = () => {}
  const saved = new Promise<void>((resolve) => (arrived = resolve))
  await page.route('**/api/pets', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    await route.fetch()
    arrived()
  })
  await button(page, 'Add pet').click()
  await saved
  await page.route('**/api/care-items', (route) => route.fulfill({ status: 401, json: {} }))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(button(page, 'Sign in again')).toBeVisible()
  await page.unroute('**/api/care-items')
  await button(page, 'Sign in again').click()

  await expect(field(page, 'Name')).toHaveValue('Takumi')
  await page.unroute('**/api/pets')
  await button(page, 'Add pet').click()
  await expect(page.getByRole('status')).toHaveText('Added Takumi')
  expect(await list(request, '/pets')).toHaveLength(2)
})

test('a lost pet is not added again after Cancel', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  const { restore } = await loseAnswer(page, 'pets', true)
  await page.goto('/settings')
  const add = async () => {
    await button(page, 'Add a pet').click()
    await fillPet(page, 'Takumi')
    await button(page, 'Add pet').click()
  }
  await add()
  await expect(page.locator('[data-problem]')).toBeVisible()
  restore()
  await button(page, 'Cancel').click()

  await add()
  await expect(field(page, 'Name')).toHaveAccessibleDescription(
    'Takumi has already been added. Edit it above, or use another name.',
  )
  await expect(field(page, 'Name')).toBeFocused()
  // It wasn't on the screen until now.
  await expect(page.getByRole('heading', { name: 'Takumi' })).toBeVisible()
  expect(await list(request, '/pets')).toHaveLength(2)
})

test('a pet that is there already is not added again', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/setup')
  await fillPet(page, ' takumi')
  await button(page, 'Add pet').click()
  await expect(field(page, 'Name')).toHaveAccessibleDescription(
    'Takumi has already been added. You can add its vaccines and meds in Settings.',
  )
  expect(await list(request, '/pets')).toHaveLength(1)

  await field(page, 'Name').fill('Enzo')
  await button(page, 'Add pet').click()
  await expect(heading(page)).toHaveText('Vaccines and meds for Enzo')
})

test('a shot that is there already is not added again', async ({ page, request }) => {
  const pet = await addPet(request)
  await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
  await addItem(request, { pet_id: pet.id, name: 'Lyme', active: false })
  const words = {
    '/setup': [
      'Rabies is already in the list. You can change it in Settings.',
      'Lyme is no longer tracked. You can track it again in Settings.',
    ],
    '/settings': [
      'Rabies is already in the list. Change it there, or use another name.',
      'Lyme is no longer tracked. Track it again under Not tracked.',
    ],
  }
  for (const [path, [active, inactive]] of Object.entries(words)) {
    await page.goto(path === '/setup' ? `/setup?pet=${pet.id}` : path)
    if (path === '/settings') await button(page, 'Add a vaccine or med for Takumi').click()
    await field(page, 'Name').fill('rabies ')
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveAccessibleDescription(active)
    await field(page, 'Name').fill('LYME')
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveAccessibleDescription(inactive)
  }
  expect(await list(request, '/care-items')).toHaveLength(2)
})

test('a last given date for what is there already is sent to Add', async ({ page, request }) => {
  const given = shift(await today(request), -148)
  const pet = await addPet(request)
  await addItem(request, { pet_id: pet.id, name: 'Rabies' })
  await addItem(request, { pet_id: pet.id, name: 'Lyme', active: false })
  const inactive = {
    '/setup': 'Lyme is no longer tracked. You can track it again in Settings.',
    '/settings': 'Lyme is no longer tracked. Track it again under Not tracked.',
  }
  for (const { path, open } of FULL_FORMS) {
    await open(page, pet)
    await field(page, 'Last given').fill(given)
    await field(page, 'Name').fill('Rabies')
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveAccessibleDescription(
      'Rabies is already in the list. To save when it was given, log it under Add.',
    )
    await field(page, 'Name').fill('Lyme')
    await button(page, 'Add vaccine').click()
    await expect(field(page, 'Name')).toHaveAccessibleDescription(
      `${inactive[path as keyof typeof inactive]} Then log when it was given under Add.`,
    )
  }
  expect(await list(request, '/care-items')).toHaveLength(2)
  expect(await list(request, '/care-events')).toEqual([])
})

test('renaming to a name that is there already is allowed', async ({ page, request }) => {
  const pet = await addPet(request)
  await addItem(request, { pet_id: pet.id, name: 'Rabies' })
  const other = await addItem(request, { pet_id: pet.id, name: 'Rabbies' })
  await page.goto(`/settings/items/${other.id}`)
  await field(page, 'Name').fill('Rabies')
  await button(page, 'Save').click()
  await expect(page.getByRole('status')).toHaveText('Saved Rabies')
})

/** What a PUT of the item replaces. */
function itemBody({ name, initial_next_due, repeat_every, repeat_unit, is_rabies, active }: CareItem) {
  return { name, initial_next_due, repeat_every, repeat_unit, is_rabies, active }
}

test('saving a pet keeps what the other person changed', async ({ page, request }) => {
  const pet = await addPet(request)
  const day = await today(request)
  await page.goto(`/settings/pets/${pet.id}`)
  await field(page, 'Name').fill('Taku')
  await replace(request, `/pets/${pet.id}`, {
    name: 'Takumi',
    species: 'dog',
    color: 'gray',
    sex: 'female',
    breed: 'Shiba Inu',
    birth_date: shift(day, -500),
    birth_date_is_estimate: true,
  })
  await button(page, 'Save').click()
  await expect(page).toHaveURL('/settings')
  expect(await list(request, '/pets')).toMatchObject([
    {
      name: 'Taku',
      sex: 'female',
      breed: 'Shiba Inu',
      birth_date: shift(day, -500),
      birth_date_is_estimate: true,
    },
  ])
})

test('saving an item keeps what the other person changed', async ({ page, request }) => {
  const { item, day } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  await field(page, 'Name').fill('Heartworm chew')
  const theirs = {
    ...itemBody(item),
    initial_next_due: shift(day, 3),
    repeat_every: 1,
    repeat_unit: 'week',
    active: false,
  }
  await replace(request, `/care-items/${item.id}`, theirs)
  await button(page, 'Save').click()
  await expect(page).toHaveURL('/settings')
  expect(await list(request, '/care-items')).toMatchObject([{ ...theirs, name: 'Heartworm chew' }])
})

test('a pet or item that cannot be read first is not saved', async ({ page, request }) => {
  const { pet, item } = await seedMed(request)
  for (const [path, api] of [['pets', `pets/${pet.id}`], ['items', `care-items/${item.id}`]]) {
    await page.goto(`/settings/${path}/${api.split('/')[1]}`)
    await field(page, 'Name').fill('Other')
    const sent: string[] = []
    await page.route(`**/api/${api}`, async (route) => {
      sent.push(route.request().method())
      await (route.request().method() === 'GET' ? route.abort() : route.continue())
    })
    await button(page, 'Save').click()
    await expect(page.getByRole('alert')).toHaveText(
      "Couldn't check for newer changes, so this try saved nothing. Try again.",
    )
    await expect(field(page, 'Name')).toHaveValue('Other')
    expect(sent).toEqual(['GET'])
  }
})

test('stopping and tracking again keep what the other person changed', async ({ page, request }) => {
  const { item, day } = await seedMed(request)
  await addEvent(request, { care_item_id: item.id, given_on: day })
  await page.goto(`/settings/items/${item.id}`)
  await expect(button(page, 'Stop tracking')).toBeVisible()
  await replace(request, `/care-items/${item.id}`, { ...itemBody(item), repeat_every: 1 })
  await button(page, 'Stop tracking').click()
  await expect(button(page, 'Track again')).toBeVisible()
  expect(await list(request, '/care-items')).toMatchObject([{ repeat_every: 1, active: false }])

  await replace(request, `/care-items/${item.id}`, {
    ...itemBody(item),
    repeat_every: 2,
    active: false,
  })
  await button(page, 'Track again').click()
  await expect(page.getByRole('status')).toHaveText('Tracking Heartworm again')
  expect(await list(request, '/care-items')).toMatchObject([{ repeat_every: 2, active: true }])
})

/** As when the person comes back to the app. */
async function comeBack(page: Page, path: string): Promise<void> {
  const loaded = page.waitForResponse(`**/api${path}`)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await loaded
}

for (const reloads of [false, true]) {
  const when = reloads ? 'after the form has loaded again' : 'when the form has not loaded again'

  test(`half a repeat is not mixed with the other person's, ${when}`, async ({ page, request }) => {
    const { item } = await seedMed(request)
    await page.goto(`/settings/items/${item.id}`)
    await field(page, 'Repeats every').fill('2')
    await replace(request, `/care-items/${item.id}`, {
      ...itemBody(item),
      name: 'Chew',
      repeat_every: 6,
      repeat_unit: 'week',
    })
    if (reloads) {
      await comeBack(page, `/care-items/${item.id}`)
      await expect(field(page, 'Name')).toHaveValue('Chew')
      await expect(field(page, 'Repeats every')).toHaveValue('2')
      await expect(field(page, 'Unit')).toHaveValue('month')
    }
    await button(page, 'Save').click()
    await expect(page.getByRole('status')).toHaveText('Saved Chew')
    expect(await list(request, '/care-items')).toMatchObject([{ repeat_every: 2, repeat_unit: 'month' }])
  })

  test(`a guessed birth date is not marked exact, ${when}`, async ({ page, request }) => {
    const day = await today(request)
    const fields = { name: 'Takumi', species: 'dog', color: 'gray', sex: 'male', breed: 'Mixed' } as const
    const guess = { birth_date: shift(day, -500), birth_date_is_estimate: true }
    const pet = await addPet(request, { ...fields, ...guess })
    await page.goto(`/settings/pets/${pet.id}`)
    await field(page, 'Birth date (if known)').fill(shift(day, -400))
    await replace(request, `/pets/${pet.id}`, {
      ...fields,
      breed: 'Shiba Inu',
      birth_date: shift(day, -450),
      birth_date_is_estimate: false,
    })
    if (reloads) {
      await comeBack(page, `/pets/${pet.id}`)
      await expect(field(page, 'Breed (optional)')).toHaveValue('Shiba Inu')
      await expect(field(page, 'Birth date (if known)')).toHaveValue(shift(day, -400))
      await expect(field(page, 'The birth date is a guess')).toBeChecked()
    }
    await button(page, 'Save').click()
    await expect(page.getByRole('status')).toHaveText('Saved Takumi')
    expect(await list(request, '/pets')).toMatchObject([
      { breed: 'Shiba Inu', birth_date: shift(day, -400), birth_date_is_estimate: true },
    ])
  })
}

test("a pair that was typed and taken back stays the other person's", async ({ page, request }) => {
  const { item } = await seedMed(request)
  await page.goto(`/settings/items/${item.id}`)
  await field(page, 'Name').fill('Chew')
  await field(page, 'Repeats every').fill('2')
  await field(page, 'Unit').selectOption('week')
  await field(page, 'Repeats every').fill('3')
  await field(page, 'Unit').selectOption('month')
  await replace(request, `/care-items/${item.id}`, { ...itemBody(item), repeat_every: 6, repeat_unit: 'week' })
  await button(page, 'Save').click()
  await expect(page.getByRole('status')).toHaveText('Saved Chew')
  expect(await list(request, '/care-items')).toMatchObject([
    { name: 'Chew', repeat_every: 6, repeat_unit: 'week' },
  ])
})
