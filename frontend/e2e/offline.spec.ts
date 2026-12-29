import type { APIRequestContext, BrowserContext, Page } from '@playwright/test'

import {
  addDocument,
  addDog,
  addEvent,
  addItem,
  expect,
  expectAccessible,
  pdf,
  replace,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'
import { expectWellBuilt } from './measure.ts'

test.beforeEach(({ request }) => reset(request))

const NOTE = "You're offline, so nothing can be saved."

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page, dog: string) => page.getByRole('region', { name: dog })
const line = (page: Page) => page.locator('.saved-line')
const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
const isSaved = (page: Page) => expect(line(page)).toContainText(/^Saved offline, updated \w+ \d+ at /)

/** Two dogs, each with a rabies certificate. Takumi's is due in ten days. */
async function seed(request: APIRequestContext) {
  const day = await today(request)
  const dogs = []
  for (const [name, due] of [['Takumi', 10], ['Enzo', 500]] as const) {
    const dog = await addDog(request, { name })
    const item = await addItem(request, { dog_id: dog.id, name: 'Rabies', is_rabies: true })
    const file = await addDocument(request, dog.id, `${name}.pdf`, pdf(2, name))
    const event = await addEvent(request, {
      care_item_id: item.id,
      given_on: shift(day, -5),
      next_due_as_printed: shift(day, due),
      tag_number: `T-${name}`,
      document_id: file.id,
    })
    dogs.push({ dog, item, file, event })
  }
  return { day, takumi: dogs[0], enzo: dogs[1] }
}

/** Opens proof, waits until it is saved, and cuts the connection. */
async function saveThenCut(page: Page, context: BrowserContext) {
  await page.goto('/proof')
  await isSaved(page)
  await context.setOffline(true)
}

test('proof, summary and certificate open offline, for both dogs', async ({ page, context, request }) => {
  await seed(request)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty()
  await saveThenCut(page, context)
  for (const name of ['Enzo', 'Takumi']) {
    await page.getByRole('navigation', { name: 'Choose a dog' }).getByRole('link', { name }).click()
    await expect(card(page, name)).toContainText(`Tag: T-${name}`)
    await isSaved(page)
    await button(page, 'Show rabies certificate').click()
    const viewer = page.getByRole('dialog', { name: `${name}.pdf` })
    await expect(viewer.getByRole('img')).toHaveCount(2)
    await expect(viewer.getByRole('button', { name: 'Share original' })).toBeEnabled()
    await viewer.getByRole('button', { name: 'Close' }).click()
    const download = page.waitForEvent('download')
    await button(page, 'Share vaccine summary').click()
    expect((await download).suggestedFilename()).toContain(`${name} vaccine summary`)
  }
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByText(NOTE)).toHaveCount(0)
  await expectAccessible(page, ['light'])
  await expectWellBuilt(page)
})

test('certificate and summary are shared together to keep a copy', async ({ page, request }) => {
  const { day } = await seed(request)
  await page.goto('/proof')
  const names: string[] = []
  page.on('download', (download) => names.push(download.suggestedFilename()))
  await button(page, 'Save a copy to Files').click()
  await expect.poll(() => names.sort()).toEqual([`Takumi vaccine summary ${day}.pdf`, 'Takumi.pdf'])
})

test('a vaccine that expires while offline says so', async ({ page, context, request }) => {
  await page.clock.install()
  await seed(request)
  await saveThenCut(page, context)
  await expect(card(page, 'Takumi')).toContainText('Rabies is current until')
  await page.clock.fastForward(11 * 24 * 60 * 60 * 1000)
  await expect(card(page, 'Takumi')).toContainText('Rabies expired on')
  await isSaved(page)
})

test('an expired session still shows proof, with a way to sign in', async ({ page, request }) => {
  await seed(request)
  await page.goto('/proof')
  await isSaved(page)
  await page.route('**/api/**', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await page.reload()
  await expect(page.getByRole('region', { name: 'Your session has expired' })).toBeVisible()
  await expect(card(page, 'Takumi')).toContainText('Tag: T-Takumi')
  await isSaved(page)
  await button(page, 'Show rabies certificate').click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(2)
})

test('a replaced certificate is replaced on the phone, right after the save', async ({
  page,
  context,
  request,
}) => {
  const { takumi } = await seed(request)
  await saveThenCut(page, context)
  await context.setOffline(false)
  await page.goto(`/events/${takumi.event.id}`)
  await button(page, 'Remove').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'new.pdf', mimeType: 'application/pdf', buffer: pdf(1, 'New') })
  await expect(page.getByRole('group', { name: 'Paperwork' }).locator('strong')).toHaveText('new.pdf')
  await button(page, 'Save').click()
  await expect(page.getByRole('status')).toHaveText('Rabies saved for Takumi')

  const saved = () =>
    page.evaluate(async () => {
      const copies = (await caches.keys()).filter((name) => name.startsWith('proof-copy-'))
      const paths = await Promise.all(
        copies.map(async (name) => (await (await caches.open(name)).keys()).map(({ url }) => url)),
      )
      return paths.flat().join()
    })
  await expect.poll(saved).not.toContain(`/documents/${takumi.file.id}/`)
  expect(await saved()).toContain('/pages/1')
  await context.setOffline(true)
  await tab(page, 'Proof').click()
  await button(page, 'Show rabies certificate').click()
  await expect(page.getByRole('dialog', { name: 'new.pdf' }).getByRole('img')).toHaveCount(1)
})

test('the saved copy shows at once, then what has changed', async ({ page, request }) => {
  const { day, takumi } = await seed(request)
  await page.goto('/proof')
  await isSaved(page)
  const { id, care_item_id, document, created_by, created_at, ...fields } = takumi.event
  await replace(request, `/care-events/${id}`, { ...fields, tag_number: 'T-NEW', given_on: day })
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/**', async (route) => {
    await held
    await route.continue()
  })
  await page.reload()
  await expect(card(page, 'Takumi')).toContainText('T-Takumi')
  release()
  await expect(card(page, 'Takumi')).toContainText('T-NEW')
})

test('a full phone says that it is not saved, and can try again', async ({ page, request }) => {
  await seed(request)
  await page.addInitScript(() => {
    const put = Cache.prototype.put
    Object.assign(window, { full: true })
    Cache.prototype.put = function (...given) {
      if ((window as unknown as { full: boolean }).full) {
        return Promise.reject(new DOMException('Full', 'QuotaExceededError'))
      }
      return put.apply(this, given)
    }
  })
  await page.goto('/proof')
  await expect(line(page)).toContainText('Not saved offline. This phone is full.')
  await expect(card(page, 'Takumi')).toContainText('T-Takumi')
  await expectAccessible(page, ['light'])
  await page.evaluate(() => Object.assign(window, { full: false }))
  await line(page).getByRole('button', { name: 'Try again' }).click()
  await isSaved(page)
})

test('offline, nothing can be saved, and typing stays', async ({ page, context, request }) => {
  const { takumi } = await seed(request)
  await page.goto(`/add?type=shot&dog=${takumi.dog.id}&item=${takumi.item.id}`)
  await page.getByLabel('Tag number').fill('T-9')
  await expect(button(page, 'Save vaccine')).toBeEnabled()
  await context.setOffline(true)
  await expect(page.getByText(NOTE)).toBeVisible()
  await expect(button(page, 'Save vaccine')).toBeDisabled()
  await expect(button(page, 'Attach a photo or PDF')).toBeDisabled()
  await expectAccessible(page)
  await expectWellBuilt(page)

  await context.setOffline(false)
  await expect(page.getByText(NOTE)).toHaveCount(0)
  await expect(page.getByLabel('Tag number')).toHaveValue('T-9')
  await expect(button(page, 'Save vaccine')).toBeEnabled()
})

test('it finds out by itself that the server is gone, and back', async ({ page, request }) => {
  await seed(request)
  await page.goto('/')
  await expect(page.getByText(NOTE)).toHaveCount(0)
  await page.route('**/api/**', (route) => route.abort())
  await tab(page, 'Dogs').click()
  await expect(page.getByText(NOTE)).toBeVisible()
  await page.unroute('**/api/**')
  await expect(page.getByText(NOTE)).toHaveCount(0, { timeout: 8000 })
})

test('Today and a profile say they need a connection, and lead to proof', async ({
  page,
  context,
  request,
}) => {
  await seed(request)
  await saveThenCut(page, context)
  for (const name of ['Today', 'Dogs']) {
    await tab(page, name).click()
    await expect(page.getByText('This screen needs a connection.')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('link', { name: 'Open vaccine proof' }).click()
    await expect(card(page, 'Takumi')).toBeVisible()
  }
})
