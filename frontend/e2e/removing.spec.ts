import type { APIRequestContext, Page } from '@playwright/test'

import type { CareEvent, CareItem, DocumentInfo, Pet } from '../src/types.ts'
import {
  addDocument,
  addPet,
  addEvent,
  addItem,
  addVisit,
  addWeight,
  archive,
  expect,
  expectAccessible,
  list,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

// Archiving a pet, and deleting for good a pet in the archive or an item that isn't tracked.

test.beforeEach(({ request }) => reset(request))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const message = (page: Page) => page.getByRole('status')
const archived = (page: Page) => page.getByRole('region', { name: 'Archived' })

test('a pet is archived, and restored as it was', async ({ page, request }) => {
  const day = await today(request)
  const pet = await addPet(request)
  await addPet(request, { name: 'Enzo' })
  await addItem(request, { pet_id: pet.id, name: 'DHPP', initial_next_due: shift(day, -2) })
  await page.goto(`/settings/pets/${pet.id}`)
  await expect(button(page, 'Delete Takumi')).toHaveCount(0)

  await button(page, 'Archive Takumi').click()
  const dialog = page.getByRole('dialog', { name: 'Archive Takumi?' })
  await expect(dialog).toContainText('Nothing is deleted')
  await expectAccessible(page)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(button(page, 'Archive Takumi')).toBeFocused()
  expect(await list(request, '/pets')).toHaveLength(2)

  await button(page, 'Archive Takumi').click()
  await dialog.getByRole('button', { name: 'Archive' }).click()
  await expect(page).toHaveURL('/settings')
  await expect(message(page)).toHaveText('Archived Takumi')
  await expect(archived(page).getByRole('link', { name: /Takumi/ })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Edit Takumi' })).toHaveCount(0)
  await expectAccessible(page)

  await page.getByRole('link', { name: 'Back to Today' }).click()
  await expect(page.getByRole('link', { name: /^Enzo, / })).toBeVisible()
  await expect(page.getByText(/Takumi|DHPP/)).toHaveCount(0)

  await page.goto('/settings')
  await archived(page).getByRole('button', { name: 'Restore' }).click()
  await expect(archived(page)).toHaveCount(0)
  await expect(message(page)).toHaveText('Restored Takumi')
  await expect(page.getByRole('link', { name: 'Edit Takumi' })).toBeFocused()
  await expect(page.getByRole('link', { name: /DHPP/ })).toBeVisible()
})

test('a pet is deleted from the archive once its name is typed', async ({ page, request }) => {
  const day = await today(request)
  await addPet(request, { name: 'Enzo' })
  const pet = await addPet(request, { name: "O'Malley" })
  const item = await addItem(request, { pet_id: pet.id, name: 'Rabies' })
  await addItem(request, { pet_id: pet.id, name: 'Drops', kind: 'med' })
  const file = await addDocument(request, pet.id)
  await addEvent(request, { care_item_id: item.id, given_on: day, document_id: file.id })
  await addEvent(request, { care_item_id: item.id, given_on: shift(day, -400) })
  await addVisit(request, { pet_id: pet.id, visited_on: day })
  await addWeight(request, { pet_id: pet.id, weighed_on: day, weight_lb: 20 })
  await archive(request, pet)

  await page.goto('/settings')
  await archived(page).getByRole('link', { name: /O'Malley/ }).click()
  await expect(page.getByText('In the archive')).toBeVisible()
  await expect(button(page, "Archive O'Malley")).toHaveCount(0)
  await button(page, "Delete O'Malley").click()
  const dialog = page.getByRole('dialog', { name: "Delete O'Malley for good?" })
  await expect(dialog).toContainText(
    "1 vaccine, 1 med, 2 records, 1 visit, 1 weight and 1 file go too. This can't be undone.",
  )
  await expectAccessible(page)

  const typed = dialog.getByLabel("Type O'Malley to confirm")
  const confirm = dialog.getByRole('button', { name: 'Delete for good' })
  await expect(typed).toBeFocused()
  await expect(confirm).toBeDisabled()
  await typed.fill('Enzo')
  await typed.press('Enter')
  await expect(confirm).toBeDisabled()
  expect(await list(request, '/pets?archived=true')).toHaveLength(1)

  // As an iPhone writes it.
  await typed.fill(' o’malley ')
  await confirm.click()
  await expect(page).toHaveURL('/settings')
  await expect(message(page)).toHaveText("Deleted O'Malley")
  await expect(archived(page)).toHaveCount(0)
  expect(await list(request, '/pets?archived=true')).toEqual([])
  for (const path of ['/care-items', '/care-events', '/visits', '/weights', '/documents']) {
    expect(await list(request, path), path).toEqual([])
  }
})

test('with every pet archived, each screen leads to Settings and not to setup', async ({ page, request }) => {
  const pet = await addPet(request)
  await page.goto(`/settings/pets/${pet.id}`)
  await button(page, 'Archive Takumi').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click()
  await expect(archived(page)).toBeVisible()
  await page.getByRole('link', { name: 'Back to Today' }).click()
  await expect(archived(page)).toBeVisible()
  await expect(page).toHaveURL('/settings')
  for (const path of ['/', '/add', '/pets', '/proof', `/proof/${pet.id}`]) {
    await page.goto(path)
    await expect(page, path).toHaveURL('/settings')
  }

  // The list of pets comes last, when the archive is known to be empty.
  await page.route('**/api/pets', async (route) => {
    await new Promise((done) => setTimeout(done, 500))
    await route.continue()
  })
  await button(page, 'Restore').click()
  await expect(page.getByRole('link', { name: 'Edit Takumi' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to Today' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: /^Takumi, / })).toBeVisible()
})

test('deleting the last pet leads to setup', async ({ page, request }) => {
  const pet = await addPet(request)
  await archive(request, pet)
  await page.goto(`/settings/pets/${pet.id}`)
  await button(page, 'Delete Takumi').click()
  await page.getByLabel('Type Takumi to confirm').fill('Takumi')
  await button(page, 'Delete for good').click()
  await expect(page).toHaveURL('/setup')
  await expect(heading(page)).toHaveText('Add a pet')
})

test('a pet under the name of an archived one is refused with where that is', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  await archive(request, await addPet(request))
  await page.goto('/settings')
  await button(page, 'Add a pet').click()
  await page.getByLabel('Name', { exact: true }).fill('takumi')
  await page.getByLabel('Sex').selectOption('male')
  await page.getByLabel('Breed (optional)').fill('Mixed')
  await button(page, 'Add pet').click()
  await expect(page.getByRole('alert')).toHaveText(
    'Takumi is in the archive. Restore it in Settings, or use another name.',
  )
})

test('a pet that the other person restored is not deleted', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  const pet = await addPet(request)
  await archive(request, pet)
  await page.goto(`/settings/pets/${pet.id}`)
  await button(page, 'Delete Takumi').click()
  await page.getByLabel('Type Takumi to confirm').fill('Takumi')
  await request.put(`/api/pets/${pet.id}/archived`, {
    data: { archived: false },
    headers: { Origin: new URL(page.url()).origin },
  })
  await button(page, 'Delete for good').click()
  await expect(page.getByRole('alert')).toHaveText('Archive this pet before deleting it.')
  await expect(button(page, 'Archive Takumi')).toBeVisible()
  expect(await list<Pet>(request, '/pets')).toHaveLength(2)
})

test('a delete whose answer is lost is looked up', async ({ page, request }) => {
  await addPet(request, { name: 'Enzo' })
  const pet = await addPet(request)
  await archive(request, pet)
  await page.goto(`/settings/pets/${pet.id}`)
  await page.route(`**/api/pets/${pet.id}`, async (route) => {
    if (route.request().method() !== 'DELETE') return route.continue()
    await route.fetch()
    await route.abort()
  })
  await button(page, 'Delete Takumi').click()
  await page.getByLabel('Type Takumi to confirm').fill('Takumi')
  await button(page, 'Delete for good').click()
  await expect(message(page)).toHaveText('Deleted Takumi')
})

/** A vaccine with two records. One has a file of its own, the other shares its file. */
async function seedStopped(page: Page, request: APIRequestContext) {
  const day = await today(request)
  const pet = await addPet(request)
  const item = await addItem(request, { pet_id: pet.id, name: 'Rabies' })
  const other = await addItem(request, { pet_id: pet.id, name: 'DHPP' })
  const own = await addDocument(request, pet.id, 'own.pdf')
  const shared = await addDocument(request, pet.id, 'shared.pdf')
  await addEvent(request, { care_item_id: item.id, given_on: day, document_id: own.id })
  await addEvent(request, { care_item_id: item.id, given_on: shift(day, -1), document_id: shared.id })
  await addEvent(request, { care_item_id: other.id, given_on: day, document_id: shared.id })
  await page.goto(`/settings/items/${item.id}`)
  await expect(button(page, 'Delete')).toHaveCount(0)
  await button(page, 'Stop tracking').click()
  await page.getByRole('region', { name: 'Not tracked' }).getByRole('link', { name: /Rabies/ }).click()
  await expect(button(page, 'Stop tracking')).toHaveCount(0)
  await button(page, 'Delete').click()
  const dialog = page.getByRole('dialog', { name: 'Delete Rabies for good?' })
  await expect(dialog).toContainText(
    "Its 2 records and 1 file go too. A file that other records have stays. This can't be undone.",
  )
  return dialog
}

const files = async (request: APIRequestContext) =>
  (await list<DocumentInfo>(request, '/documents')).map((each) => each.original_name).sort()

for (const [choice, left] of [
  ['Delete for good', ['shared.pdf']],
  ['Delete, but keep the paperwork', ['own.pdf', 'shared.pdf']],
] as const) {
  test(`an item that is not tracked goes with its records: ${choice}`, async ({ page, request }) => {
    const dialog = await seedStopped(page, request)
    await expectAccessible(page)
    await dialog.getByRole('button', { name: choice, exact: true }).click()
    await expect(page).toHaveURL('/settings')
    await expect(message(page)).toHaveText('Deleted Rabies')
    await expect(page.getByRole('region', { name: 'Not tracked' })).toHaveCount(0)
    expect(await list<CareItem>(request, '/care-items')).toMatchObject([{ name: 'DHPP' }])
    expect(await list<CareEvent>(request, '/care-events')).toHaveLength(1)
    expect(await files(request)).toEqual(left)
  })
}

test('one record without paperwork leaves nothing to choose', async ({ page, request }) => {
  const day = await today(request)
  const pet = await addPet(request)
  const item = await addItem(request, { pet_id: pet.id, name: 'Rabies', active: false })
  await addEvent(request, { care_item_id: item.id, given_on: day })
  await page.goto(`/settings/items/${item.id}`)
  await button(page, 'Delete').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText("Its record goes too. This can't be undone.")
  await expect(dialog.getByRole('button')).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(button(page, 'Delete')).toBeFocused()
  expect(await list(request, '/care-events')).toHaveLength(1)
})
