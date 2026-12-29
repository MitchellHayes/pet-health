import type { Page } from '@playwright/test'

import {
  addDocument,
  addEvent,
  addItem,
  addPet,
  expect,
  list,
  pdf,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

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

  // Saving the form, which doesn't ask yet, leaves it a cat.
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
