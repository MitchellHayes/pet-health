import type { Locator, Page } from '@playwright/test'

import type { CareItem, Dog } from '../src/types.ts'
import {
  addDog,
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

async function fillDog(page: Page, name: string): Promise<void> {
  await field(page, 'Name').fill(name)
  await field(page, 'Sex').selectOption('female')
  await field(page, 'Breed').fill('Shiba Inu')
}

/** A dog with a med that has every field filled in. */
async function seedMed(request: Parameters<typeof today>[0]) {
  const dog = await addDog(request)
  const day = await today(request)
  const item = await addItem(request, {
    dog_id: dog.id,
    kind: 'med',
    name: 'Heartworm',
    initial_next_due: shift(day, 10),
    repeat_every: 3,
    repeat_unit: 'month',
  })
  return { dog, item, day }
}

test('with no dogs, every screen leads to setup', async ({ page }) => {
  for (const path of ['/', '/add', '/dogs', '/settings', '/settings/dogs/1', '/settings/items/1']) {
    await page.goto(path)
    await expect(page, path).toHaveURL('/setup')
    await expect(heading(page)).toHaveText('Add a dog')
  }
})

test('first run: a dog, a rabies shot and a monthly med', async ({ page, request }) => {
  const day = await today(request)
  await page.goto('/')
  await expect(page).toHaveURL('/setup')
  await fillDog(page, 'Takumi')
  await button(page, 'Add dog').click()

  await expect(heading(page)).toHaveText('Shots and meds for Takumi')
  await expect(heading(page)).toBeFocused()
  await field(page, 'Name').fill('Rabies')
  await page.getByLabel('This is the rabies shot').check()
  await field(page, 'Next due').fill(shift(day, 20))
  await button(page, 'Add shot').click()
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
  const coming = page.getByRole('region', { name: 'Coming up' }).getByRole('listitem')
  await expect(coming).toHaveCount(2)
  await expect(coming.nth(0)).toContainText('Heartworm chew')
  await expect(coming.nth(1)).toContainText('Rabies')
  expect(await list<CareItem>(request, '/care-items')).toMatchObject([
    { kind: 'shot', name: 'Rabies', is_rabies: true, next_due: shift(day, 20), active: true },
    { kind: 'med', name: 'Heartworm chew', repeat_every: 1, repeat_unit: 'month', next_due: shift(day, 4) },
  ])
})

test('setup can add another dog', async ({ page, request }) => {
  await page.goto('/setup')
  await fillDog(page, 'Takumi')
  await button(page, 'Add dog').click()
  await button(page, 'Add another dog').click()

  await expect(heading(page)).toHaveText('Add a dog')
  await expect(heading(page)).toBeFocused()
  await expect(field(page, 'Name')).toHaveValue('')
  await fillDog(page, 'Enzo')
  await button(page, 'Add dog').click()

  await expect(heading(page)).toHaveText('Shots and meds for Enzo')
  expect(await list<Dog>(request, '/dogs')).toMatchObject([{ name: 'Takumi' }, { name: 'Enzo' }])
})

test('a blank dog name is pointed out, and the rest is kept', async ({ page }) => {
  await page.goto('/setup')
  await field(page, 'Sex').selectOption('female')
  await field(page, 'Breed').fill('Shiba Inu')
  await field(page, 'Birth date (if known)').fill('2025-03-04')
  await page.getByLabel('The birth date is a guess').check()
  await button(page, 'Add dog').click()

  const name = field(page, 'Name')
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toHaveAccessibleDescription('Fill this in')
  await expect(page.getByRole('alert')).toHaveText('Fill this in')
  await expect(field(page, 'Sex')).toHaveValue('female')
  await expect(field(page, 'Breed')).toHaveValue('Shiba Inu')
  await expect(field(page, 'Birth date (if known)')).toHaveValue('2025-03-04')
  await expect(page.getByLabel('The birth date is a guess')).toBeChecked()
  await expectAccessible(page)

  await name.fill('T')
  await expect(name).not.toHaveAttribute('aria-invalid')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a date typed only partway is not saved as no date', async ({ page, request }) => {
  await page.goto('/setup')
  await fillDog(page, 'Takumi')
  await field(page, 'Birth date (if known)').focus()
  await page.keyboard.type('03')
  await button(page, 'Add dog').click()

  await expect(field(page, 'Birth date (if known)')).toHaveAccessibleDescription(
    'Finish the date, or clear it',
  )
  await expect(field(page, 'Birth date (if known)')).toBeFocused()
  expect(await list(request, '/dogs')).toEqual([])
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
  await page.route('**/api/dogs', (route) =>
    route.request().method() !== 'POST'
      ? route.continue()
      : route.fulfill({
          status: 422,
          json: {
            detail: [
              { loc: ['body', 'dog_id'], msg: 'That dog no longer exists' },
              { loc: ['body', 'name'], msg: 'Fill this in' },
            ],
          },
        }),
  )
  await button(page, 'Add dog').click()

  await expect(field(page, 'Name')).toHaveAccessibleDescription('Fill this in')
  await expect(page.getByRole('alert').filter({ hasText: 'That dog no longer exists' })).toBeVisible()
  await expect(page.getByText('Request failed')).toHaveCount(0)
})

test('a lost connection or expired session keeps what was typed', async ({ page, context }) => {
  await page.goto('/setup')
  await fillDog(page, 'Takumi')

  await context.setOffline(true)
  await button(page, 'Add dog').click()
  const problem = page.getByRole('alert')
  await expect(problem).toHaveText("Can't reach the server. Check your connection.")
  await expect(problem).toBeFocused()
  await expect(field(page, 'Name')).toHaveValue('Takumi')
  await context.setOffline(false)

  await page.route('**/api/dogs', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await button(page, 'Add dog').click()
  await expect(page.getByRole('region', { name: 'Your session has expired' })).toBeFocused()
  await expect(problem).toHaveCount(0)
  await expect(field(page, 'Name')).toHaveValue('Takumi')
  await expect(field(page, 'Breed')).toHaveValue('Shiba Inu')
  await expect(button(page, 'Add dog')).toBeEnabled()
})

test('a second tap while saving does nothing', async ({ page, request }) => {
  await page.goto('/setup')
  await fillDog(page, 'Takumi')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/dogs', async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })

  await button(page, 'Add dog').dblclick()
  await expect(button(page, 'Add dog')).toBeDisabled()
  release()

  await expect(heading(page)).toHaveText('Shots and meds for Takumi')
  expect(await list(request, '/dogs')).toHaveLength(1)
})

test('settings edits a dog and adds another', async ({ page, request }) => {
  const dog = await addDog(request, { breed: 'Shiba Inu', birth_date: '2025-03-04' })
  await page.goto('/settings')
  await page.getByRole('link', { name: 'Edit Takumi' }).click()

  await expect(heading(page)).toHaveText('Edit Takumi')
  await expect(field(page, 'Breed')).toHaveValue('Shiba Inu')
  await field(page, 'Breed').fill('Mixed')
  await button(page, 'Save').click()

  await expect(page).toHaveURL('/settings')
  await expect(page.getByRole('status')).toHaveText('Saved Takumi')
  expect(await list<Dog>(request, '/dogs')).toMatchObject([
    { id: dog.id, name: 'Takumi', breed: 'Mixed', birth_date: '2025-03-04' },
  ])

  await button(page, 'Add a dog').click()
  await expect(field(page, 'Name')).toBeFocused()
  await fillDog(page, 'Enzo')
  await button(page, 'Add dog').click()
  await expect(page.getByRole('link', { name: 'Edit Enzo' })).toBeVisible()
  await expect(button(page, 'Add a dog')).toBeFocused()

  await button(page, 'Add a shot or med for Enzo').click()
  await field(page, 'Name').fill('DHPP')
  await button(page, 'Add shot').click()
  await expect(page.getByRole('link', { name: /DHPP/ })).toBeVisible()
  await expect(button(page, 'Add a shot or med for Enzo')).toBeFocused()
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

test('an item with records is stopped, not deleted', async ({ page, request }) => {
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
  await expect(dialog).toBeVisible()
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
    'This item has been logged. Stop tracking it instead.',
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

/** Setup for a new dog, with its shots and meds still to add. */
async function startItems(page: Page, request: Parameters<typeof today>[0]): Promise<Dog> {
  const dog = await addDog(request)
  await page.goto(`/setup?dog=${dog.id}`)
  await expect(heading(page)).toHaveText('Shots and meds for Takumi')
  return dog
}

for (const leave of ['Done', 'Add another dog']) {
  const after = (page: Page) =>
    leave === 'Done'
      ? expect(page).toHaveURL('/')
      : expect(heading(page)).toHaveText('Add a dog')

  test(`${leave} asks before dropping a shot that was typed`, async ({ page, request }) => {
    const dog = await startItems(page, request)
    const day = await today(request)
    await field(page, 'Name').fill('Rabies')
    await page.getByLabel('This is the rabies shot').check()
    await field(page, 'Next due').fill(shift(day, 20))

    await button(page, leave).click()
    const dialog = page.getByRole('dialog', { name: 'Leave without adding Rabies?' })
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(`/setup?dog=${dog.id}`)
    await expect(button(page, leave)).toBeFocused()
    await expect(field(page, 'Name')).toHaveValue('Rabies')
    await expect(page.getByLabel('This is the rabies shot')).toBeChecked()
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
      page.getByRole('dialog', { name: 'Leave without adding this shot or med?' }),
    ).toBeVisible()
  })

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
    await button(page, 'Add shot').click()
    await expect(field(page, 'Name')).toHaveValue('')

    await button(page, leave).click()

    await after(page)
  })
}

for (const [open, save] of [
  ['Add a dog', 'Add dog'],
  ['Add a shot or med for Takumi', 'Add shot'],
]) {
  test(`${open}: Cancel waits while saving`, async ({ page, request }) => {
    await addDog(request)
    await page.goto('/settings')
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    await page.route(/\/api\/(dogs|care-items)$/, async (route) => {
      if (route.request().method() === 'POST') await held
      await route.continue()
    })
    await button(page, open).click()
    await field(page, 'Name').fill('Rex')
    if (save === 'Add dog') await fillDog(page, 'Rex')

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

  await page.getByRole('radio', { name: 'Shot' }).check()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('radio', { name: 'Med' }).check()
  await expect(field(page, 'Unit')).not.toHaveAttribute('aria-invalid')
})

test('choosing Dark applies at once and survives a reload', async ({ page, request }) => {
  await addDog(request)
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
  await expect(heading(page)).toHaveText('Add a dog')
  await expectAccessible(page)

  const { dog, item } = await seedMed(request)
  const other = await addDog(request, { name: 'Enzo' })
  const rex = await addDog(request, { name: 'Rex' })
  await addItem(request, { dog_id: other.id, name: 'Rabies', is_rabies: true })
  await addItem(request, { dog_id: rex.id, name: 'Old shot', active: false })

  await page.goto(`/setup?dog=${dog.id}`)
  await expect(page.getByRole('list', { name: 'Added so far' })).toBeVisible()
  await expectAccessible(page)

  await page.goto('/settings')
  await expect(page.getByRole('link', { name: 'Edit Rex' })).toBeVisible()
  await button(page, 'Add a dog').click()
  await expectAccessible(page)

  await page.goto(`/settings/dogs/${dog.id}`)
  await expect(field(page, 'Breed')).toBeVisible()
  await expectAccessible(page)

  await page.goto(`/settings/items/${item.id}`)
  await field(page, 'Name').fill('')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText('Fill this in')
  await expectAccessible(page)
})
