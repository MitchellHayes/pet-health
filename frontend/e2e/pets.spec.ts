import type { APIRequestContext, Page } from '@playwright/test'

import {
  addDocument,
  addEvent,
  addItem,
  addPet,
  archive,
  expect,
  expectAccessible,
  list,
  pdf,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'
import { long, wordy } from './longNames.ts'
import { expectWellBuilt } from './measure.ts'

// Dogs and cats side by side, and what is left of the time when there were only dogs.

test.beforeEach(({ request }) => reset(request))

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const message = (page: Page) => page.getByRole('status')
const rows = (page: Page, name: string) => page.getByRole('region', { name }).getByRole('listitem')

const OUTDATED = 'Pet Health was updated. Close the app fully, then open it again.'

test('a dog and a cat with the same med have a row each, and one tap logs one of them', async ({ page, request }) => {
  const day = await today(request)
  const med = {
    kind: 'med',
    name: 'Flea drops',
    repeat_every: 1,
    repeat_unit: 'month',
    initial_next_due: shift(day, 4),
  } as const
  const takumi = await addPet(request)
  const mozzie = await addPet(request, { name: 'Mozzie', species: 'cat', breed: '' })
  for (const pet of [takumi, mozzie]) await addItem(request, { ...med, pet_id: pet.id })
  await page.goto('/')
  await expect(rows(page, 'Next 30 days')).toHaveCount(2)
  await expect(page.getByText("Then it's Flea drops for Takumi and Flea drops for Mozzie.")).toBeVisible()

  await page.getByRole('button', { name: 'Mark given Flea drops for Takumi' }).click()
  await expect(message(page)).toContainText('Flea drops logged for Takumi.')
  const logged = await list<{ care_item_id: number }>(request, '/care-events')
  expect(logged).toHaveLength(1)
  expect(await list(request, `/care-items?pet_id=${mozzie.id}`)).toMatchObject([{ next_due: shift(day, 4) }])

  // Two dogs still share a row, and they are "both dogs" whatever else there is.
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(message(page)).toHaveText('Undone: Flea drops for Takumi.')
  const enzo = await addPet(request, { name: 'Enzo' })
  await addItem(request, { ...med, pet_id: enzo.id })
  await page.reload()
  await expect(rows(page, 'Next 30 days')).toHaveCount(2)
  await page.getByRole('button', { name: 'Mark given Flea drops for both dogs' }).click()
  await expect(message(page)).toContainText('Flea drops logged for both dogs.')
  expect(await list(request, '/care-events')).toHaveLength(2)
  expect(await list(request, `/care-items?pet_id=${mozzie.id}`)).toMatchObject([{ next_due: shift(day, 4) }])
})

test('without a breed it says what the pet is', async ({ page, request }) => {
  const mozzie = await addPet(request, { name: 'Mozzie', species: 'cat', breed: '', sex: 'female' })
  await page.goto(`/pets/${mozzie.id}`)
  await expect(page.getByText('Cat, female', { exact: true })).toBeVisible()
  await page.goto(`/proof/${mozzie.id}`)
  await expect(page.getByText('Cat, female', { exact: true })).toBeVisible()

  // Saving something else leaves it a cat.
  await page.goto(`/settings/pets/${mozzie.id}`)
  await page.getByLabel('Breed (optional)').fill('Manx')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(message(page)).toHaveText('Saved Mozzie')
  expect(await list(request, '/pets')).toMatchObject([{ species: 'cat', breed: 'Manx' }])
})

test('an address from when there were only dogs leads to the new one', async ({ page, request }) => {
  const day = await today(request)
  await addPet(request)
  const enzo = await addPet(request, { name: 'Enzo' })
  const item = await addItem(request, { pet_id: enzo.id, name: 'Rabies' })
  await addEvent(request, { care_item_id: item.id, given_on: day })
  for (const [old, now] of [
    [`/dogs/${enzo.id}`, `/pets/${enzo.id}`],
    [`/dogs/${enzo.id}/history?show=vaccines`, `/pets/${enzo.id}/history?show=vaccines`],
    [`/settings/dogs/${enzo.id}`, `/settings/pets/${enzo.id}`],
  ]) {
    await page.goto(old)
    await expect(page).toHaveURL(now)
    await expect(heading(page)).toContainText('Enzo')
  }
  await page.goto('/dogs')
  await expect(page).toHaveURL(/\/pets\/\d+$/)
  await page.goto(`/add?type=weight&dog=${enzo.id}`)
  await expect(page.getByRole('button', { name: 'Enzo', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.goto(`/setup?dog=${enzo.id}`)
  await expect(heading(page)).toHaveText('Vaccines and meds for Enzo')
})

/** Changes the copy of proof on the phone into the one saved when there were only dogs. */
async function makeOlder(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const old = (path: string) => path.replace('/pets/', '/dogs/')
    const dogOf = ({ species: _, color: _color, ...dog }: Record<string, unknown>) => dog
    const current = await caches.open('proof-current')
    const { pets, files, ...rest } = await (await current.match('/current'))!.json()
    const copy = await caches.open(rest.cache)
    for (const request of await copy.keys()) {
      const { pathname } = new URL(request.url)
      let answer = (await copy.match(request))!
      if (pathname.endsWith('/vaccine-proof')) {
        const { pet, ...proof } = await answer.json()
        for (const { events } of proof.vaccines) {
          for (const event of events) {
            if (!event.document) continue
            event.document.dog_id = event.document.pet_id
            delete event.document.pet_id
          }
        }
        answer = Response.json({ ...proof, dog: dogOf(pet) })
      }
      await copy.delete(request)
      await copy.put(old(pathname), answer)
    }
    const moved = Object.fromEntries(Object.entries(files).map(([path, sum]) => [old(path), sum]))
    await current.put('/current', Response.json({ ...rest, dogs: pets.map(dogOf), files: moved }))
  })
}

test('proof saved when there were only dogs opens offline, and is replaced once online', async ({ page, context, request }) => {
  const day = await today(request)
  const takumi = await addPet(request, { breed: 'Shiba Inu', sex: 'female' })
  const item = await addItem(request, { pet_id: takumi.id, name: 'Rabies', is_rabies: true })
  const file = await addDocument(request, takumi.id)
  await addEvent(request, {
    care_item_id: item.id,
    given_on: day,
    next_due_as_printed: shift(day, 300),
    tag_number: 'T-1',
    document_id: file.id,
  })
  await page.goto('/proof')
  await expect(page.getByText(/^Saved offline/)).toBeVisible()
  await makeOlder(page)

  // Every request fails, but the page itself can still be loaded.
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/proof')
  await expect(page).toHaveURL(`/proof/${takumi.id}`)
  await expect(page.getByText('Shiba Inu, female')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Rabies' })).toContainText('Tag numberT-1')
  await expect(page.getByRole('button', { name: 'Share vaccine summary' })).toBeEnabled()
  await page.getByRole('button', { name: 'Show rabies certificate' }).click()
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Share original' })).toBeEnabled()

  await page.unroute('**/api/**')
  await page.goto('/proof')
  const lists = () =>
    page.evaluate(async () => Object.keys(await (await caches.match('/current', { cacheName: 'proof-current' }))!.json()))
  await expect.poll(lists).toContain('pets')
  expect(await lists()).not.toContain('dogs')
  await context.setOffline(true)
  await expect(page.getByRole('region', { name: 'Rabies' })).toContainText('Tag numberT-1')
})

test('an app that is too old says so everywhere, and still shows proof', async ({ page, request }) => {
  const takumi = await addPet(request)
  await page.goto('/proof')
  await expect(page.getByText(/^Saved offline/)).toBeVisible()

  // As the server answers an app of another version.
  await page.route('**/api/**', (route) => route.fulfill({ status: 410, json: { detail: OUTDATED } }))
  for (const path of ['/', `/pets/${takumi.id}`, '/add', '/settings']) {
    await page.goto(path)
    await expect(page.getByText(OUTDATED).first()).toBeVisible()
  }
  await page.goto('/proof')
  await expect(page.getByText(/^Not saved offline since/)).toContainText(OUTDATED)
  await expect(page.getByText("Rabies isn't tracked")).toBeVisible()
})

test('the app says which version it is with every request', async ({ page, request }) => {
  const takumi = await addPet(request)
  const without: string[] = []
  page.on('request', (sent) => {
    const { pathname } = new URL(sent.url())
    if (pathname.startsWith('/api/') && pathname !== '/api/me' && !sent.headers()['app-version']) {
      without.push(pathname)
    }
  })
  await page.goto(`/add?pet=${takumi.id}`)
  await page.locator('input[type=file]').setInputFiles({
    name: 'a.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(),
  })
  await expect(page.getByText('a.pdf')).toBeVisible()
  await expect(page.getByRole('button', { name: /^View/ })).toBeVisible()
  await page.goto('/proof')
  await expect(page.getByText(/^Saved offline/)).toBeVisible()
  expect(without).toEqual([])
})

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true })
const color = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
/** What the face in the preview is drawn with, to tell one from another. */
const drawn = (page: Page) => page.locator('.preview .pet-face').innerHTML()

test('a pet is added as a dog or a cat, with a color of its own', async ({ page, request }) => {
  await addPet(request, { name: 'Rex', color: 'orange' })
  await page.goto('/setup')
  await expect(color(page, 'Tan')).toBeChecked()
  await expect(page.getByText('Tan', { exact: true })).toBeVisible()
  const dog = await drawn(page)
  await page.getByLabel('Cat', { exact: true }).check()
  expect(await drawn(page)).not.toBe(dog)
  await page.getByLabel('Name').fill('Pixel')
  await color(page, 'Mauve').click()
  await expect(page.locator('.preview')).toHaveAttribute('data-color', 'mauve')
  await page.getByLabel('Sex').selectOption('Female')
  await expectAccessible(page)
  await button(page, 'Add pet').click()
  await expect(heading(page)).toHaveText('Vaccines and meds for Pixel')
  expect(await list(request, '/pets')).toMatchObject([
    { name: 'Rex' },
    { name: 'Pixel', species: 'cat', color: 'mauve', breed: '', sex: 'female' },
  ])
})

test('a name can bring a face and a color, until a color is picked', async ({ page }) => {
  await page.goto('/setup')
  const name = page.getByLabel('Name')
  const plain = await drawn(page)
  const faces = new Set([plain])
  for (const [species, typed, suggested] of [
    ['Dog', 'Takumi', 'Orange'],
    ['Dog', ' ENZO ', 'Tan'],
    ['Cat', 'mozzie', 'Blue'],
    ['Cat', 'Aston', 'Gold'],
  ] as const) {
    await page.getByLabel(species, { exact: true }).check()
    await name.fill(typed)
    await expect(color(page, suggested)).toBeChecked()
    faces.add(await drawn(page))
  }
  expect(faces.size).toBe(5)

  // Typed past, and the wrong species.
  await name.fill('Astonish')
  await expect(color(page, 'Orange')).toBeChecked()
  const cat = await drawn(page)
  expect(faces).not.toContain(cat)
  await name.fill('Aston')
  await page.getByLabel('Dog', { exact: true }).check()
  expect(await drawn(page)).toBe(plain)

  // What is picked stays, also if it is the one that was suggested.
  await color(page, 'Orange').click()
  await name.fill('Enzo')
  await expect(color(page, 'Orange')).toBeChecked()
  // Nothing says that there is anything special about it.
  await expect(page.locator('main')).not.toContainText(/special|egg|own face/i)
})

test('the species and color of a pet can be changed, and its records stay', async ({ page, request }) => {
  const rex = await addPet(request, { name: 'Rex', color: 'blue' })
  const item = await addItem(request, { pet_id: rex.id, name: 'Rabies' })
  await page.goto(`/settings/pets/${rex.id}`)
  await expect(color(page, 'Blue')).toBeChecked()
  // A new name suggests nothing for a pet that has a color.
  await page.getByLabel('Name').fill('Mozzie')
  await page.getByLabel('Cat', { exact: true }).check()
  await expect(color(page, 'Blue')).toBeChecked()
  await color(page, 'Gray').click()
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Saved Mozzie')
  expect(await list(request, '/pets')).toMatchObject([{ name: 'Mozzie', species: 'cat', color: 'gray' }])
  expect(await list(request, `/care-items?pet_id=${rex.id}`)).toMatchObject([{ id: item.id }])
})

test('a pet whose answer was lost is known again, though its color is taken now', async ({ page, request }) => {
  await page.goto('/setup')
  await page.getByLabel('Name').fill('Rex')
  await page.getByLabel('Sex').selectOption('Male')
  // It is saved, but neither that answer nor the look afterwards arrives.
  await page.route('**/api/pets', async (route) => {
    if (route.request().method() === 'POST') await route.fetch()
    await route.abort()
  })
  await button(page, 'Add pet').click()
  await expect(page.locator('[data-problem]')).toBeVisible()
  await page.unroute('**/api/pets')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(button(page, 'Add pet')).toBeEnabled()
  await button(page, 'Add pet').click()
  await expect(heading(page)).toHaveText('Vaccines and meds for Rex')
  expect(await list(request, '/pets')).toHaveLength(1)
})

/** Seven pets, of which the last is chosen in these tests. */
async function seedSeven(request: APIRequestContext, nameOf = (index: number) => `Pet ${index}`) {
  const pets = []
  for (let index = 1; index <= 7; index++) {
    pets.push(
      await addPet(request, { name: nameOf(index), species: index % 2 ? 'dog' : 'cat', color: 'blue' }),
    )
  }
  return pets
}

test('three pets or more are chosen from a row of faces, with the chosen one in view', async ({ page, request }) => {
  const pets = await seedSeven(request)
  const last = pets[6]
  for (const path of ['pets', 'proof']) {
    await page.goto(`/${path}/${last.id}`)
    const row = page.getByRole('navigation', { name: 'Choose a pet' })
    await expect(row.getByRole('link')).toHaveText(pets.map(({ name }) => name))
    await expect(row.locator('[aria-current]')).toHaveText(last.name)
    await expect(row.locator('[aria-current]')).toBeInViewport({ ratio: 1 })
    await expect(row.getByRole('link').first()).not.toBeInViewport()
    // The name is written in full below, and there is no large face.
    await expect(heading(page)).toContainText(last.name)
    await expect(page.locator('.lead > .pet-face')).toHaveCount(0)
    await expectAccessible(page)

    await row.getByRole('link', { name: pets[5].name }).click()
    await expect(page).toHaveURL(`/${path}/${pets[5].id}`)
    await expect(heading(page)).toBeFocused()
    await expect(row.locator('[aria-current]')).toHaveText(pets[5].name)
  }
  await page.goto(`/add?pet=${last.id}`)
  const choice = page.getByRole('group', { name: 'Pet', exact: true })
  await expect(choice.getByRole('button', { pressed: true })).toHaveText(last.name)
  await expect(choice.getByRole('button', { pressed: true })).toBeInViewport({ ratio: 1 })
  await choice.getByRole('button', { name: pets[4].name }).click()
  await expect(choice.getByRole('button', { pressed: true })).toHaveText(pets[4].name)
  await expect(page).toHaveURL(new RegExp(`pet=${pets[4].id}`))
})

test('with more than six pets, those that need something come first on Today', async ({ page, request }) => {
  const day = await today(request)
  const pets = await seedSeven(request)
  const tiles = page.getByRole('region', { name: 'Vaccines up to date' }).getByRole('link')
  const order = async () => (await tiles.locator('strong').allTextContents()).map((name) => name.slice(4)).join('')
  for (const [pet, due] of [[pets[1], 300], [pets[4], -3], [pets[5], null]] as const) {
    const item = await addItem(request, { pet_id: pet.id, name: 'Rabies' })
    const given = { care_item_id: item.id, given_on: shift(day, -400) }
    await addEvent(request, { ...given, next_due_as_printed: due && shift(day, due) })
  }
  await page.goto('/')
  await expect(tiles).toHaveCount(7)
  expect(await order()).toBe('5612347')
  await archive(request, pets[6])
  await page.reload()
  await expect(tiles).toHaveCount(6)
  expect(await order()).toBe('123456')
})

test('with three pets or more each has a card in Settings that opens', async ({ page, request }) => {
  const [rex, bo, mo] = [
    await addPet(request, { name: 'Rex' }),
    await addPet(request, { name: 'Bo', species: 'cat' }),
    await addPet(request, { name: 'Mo' }),
  ]
  const rabies = await addItem(request, { pet_id: rex.id, name: 'Rabies' })
  await addItem(request, { pet_id: rex.id, name: 'Chew', kind: 'med' })
  const old = await addItem(request, { pet_id: bo.id, name: 'Old', active: false })
  await page.goto('/settings')
  await expect(button(page, 'Bo No vaccines or meds yet')).toBeVisible()
  const card = button(page, 'Rex 1 vaccine, 1 med')
  await expect(card).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('link', { name: 'Rabies' })).toHaveCount(0)
  await card.click()
  await expect(card).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('link', { name: 'Edit Rex' })).toBeVisible()
  await expectAccessible(page)

  // It is still open after looking at something in it.
  await page.getByRole('link', { name: 'Rabies' }).click()
  await expect(page).toHaveURL(`/settings/items/${rabies.id}`)
  await page.getByRole('link', { name: 'Back to Settings' }).click()
  await expect(card).toHaveAttribute('aria-expanded', 'true')

  // Typing isn't lost with the card closed.
  await button(page, 'Add a vaccine or med for Rex').click()
  await page.getByLabel('Name').fill('Lepto')
  await card.click()
  await expect(page.getByLabel('Name')).toHaveCount(0)
  await card.click()
  await expect(page.getByLabel('Name')).toHaveValue('Lepto')
  await button(page, 'Add vaccine').click()
  await expect(button(page, 'Rex 2 vaccines, 1 med')).toBeVisible()

  // What comes back into a closed card has nothing to focus but the card.
  await button(page, 'Track again').click()
  await expect(button(page, 'Bo 1 vaccine')).toBeFocused()
  await button(page, 'Bo 1 vaccine').click()
  await expect(page.locator(`[data-item="${old.id}"]`)).toBeVisible()

  // Archiving one of three goes back to the layout for two, and restoring it returns.
  await archive(request, mo)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Pets', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Edit Rex' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Rabies' })).toBeVisible()
  await button(page, 'Restore').click()
  await expect(page.getByRole('heading', { name: 'Pets', exact: true })).toBeVisible()
  await expect(button(page, 'Mo No vaccines or meds yet')).toBeFocused()
})

test('archiving one of three brings back the two names', async ({ page, request }) => {
  const [takumi, , momo] = [
    await addPet(request),
    await addPet(request, { name: 'Enzo' }),
    await addPet(request, { name: 'Momo' }),
  ]
  await archive(request, momo)
  for (const path of ['pets', 'proof']) {
    await page.goto(`/${path}/${takumi.id}`)
    await expect(page.getByRole('link', { name: 'Switch to Enzo' })).toBeVisible()
    await expect(page.locator('.face-row')).toHaveCount(0)
    await expect(page.locator('.lead > .pet-face')).toBeVisible()
  }
})

test('an archived cat has its face, and is deleted by typing its name', async ({ page, request }) => {
  await addPet(request)
  const aston = await addPet(request, { name: 'Aston', species: 'cat', color: 'gold', breed: '' })
  await archive(request, aston)
  await page.goto('/settings')
  const row = page.getByRole('region', { name: 'Archived' }).getByRole('link', { name: 'Aston Cat' })
  await expect(row.locator('.pet-face')).toBeVisible()
  await row.click()
  await button(page, 'Delete Aston').click()
  await page.getByLabel('Type Aston to confirm').fill('aston')
  await button(page, 'Delete for good').click()
  await expect(message(page)).toHaveText('Deleted Aston')
  expect(await list(request, '/pets?archived=true')).toEqual([])
})

test.describe('seven pets with the longest names', () => {
  let ids: number[]
  test.beforeEach(async ({ request }) => {
    const pets = await seedSeven(request, (index) => (index % 2 ? long : wordy)(`Pet${index}`))
    ids = pets.map(({ id }) => id)
    await addItem(request, { pet_id: ids[6], name: long('Rabies') })
  })
  for (const [name, path] of [
    ['Today', () => '/'],
    ['a profile', () => `/pets/${ids[6]}`],
    ['proof', () => `/proof/${ids[6]}`],
    ['the form for a record', () => `/add?pet=${ids[6]}`],
    ['the form for a pet', () => '/setup'],
    ['Settings', () => '/settings'],
  ] as const) {
    test(`${name} is well built`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.goto(path())
      await expect(heading(page)).toBeVisible()
      if (name === 'Settings') await page.locator('.fold-pet').last().click()
      if (name === 'proof') await expect(page.getByText(/^Saved offline/)).toBeVisible()
      await page.waitForLoadState('networkidle')
      await expectWellBuilt(page)
    })
  }
})
