import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { APIRequestContext, BrowserContext, Page } from '@playwright/test'

import {
  addDocument,
  addPet,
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
const rabies = (page: Page) => page.getByRole('region', { name: 'Rabies' })
const isFor = (page: Page, pet: string) =>
  expect(page.getByRole('heading', { level: 1 })).toHaveText(`${pet}, vaccine proof`)
const line = (page: Page) => page.locator('.saved-line')
const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
const isSaved = (page: Page) => expect(line(page)).toContainText(/^Saved offline, updated \w+ \d+ at /)

/** Two pets, each with a rabies certificate. Takumi's is due in ten days. */
async function seed(request: APIRequestContext) {
  const day = await today(request)
  const pets = []
  for (const [name, due] of [['Takumi', 10], ['Enzo', 500]] as const) {
    const pet = await addPet(request, { name })
    const item = await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
    const file = await addDocument(request, pet.id, `${name}.pdf`, pdf(2, name))
    const event = await addEvent(request, {
      care_item_id: item.id,
      given_on: shift(day, -5),
      next_due_as_printed: shift(day, due),
      tag_number: `T-${name}`,
      document_id: file.id,
    })
    pets.push({ pet, item, file, event })
  }
  return { day, takumi: pets[0], enzo: pets[1] }
}

/** Opens proof, waits until it is saved, and cuts the connection. */
async function saveThenCut(page: Page, context: BrowserContext) {
  await page.goto('/proof')
  await isSaved(page)
  await context.setOffline(true)
}

test('proof, summary and certificate open offline, for both pets', async ({ page, context, request }) => {
  await seed(request)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty()
  await saveThenCut(page, context)
  for (const name of ['Enzo', 'Takumi']) {
    await page.getByRole('navigation', { name: 'Choose a pet' }).getByRole('link', { name }).click()
    await isFor(page, name)
    await expect(rabies(page)).toContainText(`Tag numberT-${name}`)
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
  await expectAccessible(page)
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
  await expect(rabies(page)).toContainText('Rabies is current until')
  await page.clock.fastForward(11 * 24 * 60 * 60 * 1000)
  await expect(rabies(page)).toContainText('Rabies expired on')
  await expect(rabies(page).locator('.status-mark.overdue')).toBeVisible()
  await expect(rabies(page).locator('.rabies-main')).toHaveCSS('color', 'rgb(163, 32, 15)')
  await isSaved(page)
})

test('an expired session still shows proof, with a way to sign in', async ({ page, request }) => {
  await seed(request)
  await page.goto('/proof')
  await isSaved(page)
  await page.route('**/api/**', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await page.reload()
  const notice = page.getByRole('region', { name: 'Your session has expired' })
  await expect(notice).toHaveCSS('background-color', 'rgb(227, 233, 230)')
  const [above, below] = [await notice.boundingBox(), await page.locator('.proof-header').boundingBox()]
  expect(below!.y - above!.y - above!.height).toBeGreaterThanOrEqual(20)
  await expect(rabies(page)).toContainText('Tag numberT-Takumi')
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
  await page.getByRole('button', { name: /^Remove / }).click()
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
  await expect(rabies(page)).toContainText('T-Takumi')
  release()
  await expect(rabies(page)).toContainText('T-NEW')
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
  await expect(line(page).locator('.status-mark.overdue')).toBeVisible()
  await expect(rabies(page)).toContainText('T-Takumi')
  await expectAccessible(page)
  await page.evaluate(() => Object.assign(window, { full: false }))
  await line(page).getByRole('button', { name: 'Try again' }).click()
  await isSaved(page)
})

test('offline, nothing can be saved, and typing stays', async ({ page, context, request }) => {
  const { takumi } = await seed(request)
  await page.goto(`/add?type=shot&pet=${takumi.pet.id}&item=${takumi.item.id}`)
  await page.getByLabel('Tag number').fill('T-9')
  await expect(button(page, 'Save vaccine')).toBeEnabled()
  await context.setOffline(true)
  await expect(page.getByText(NOTE)).toBeVisible()
  await expect(button(page, 'Save vaccine')).toBeDisabled()
  await expect(button(page, 'Add the paperwork Photo, scan or PDF')).toBeDisabled()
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
  await tab(page, 'Pets').click()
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
  for (const name of ['Today', 'Pets']) {
    await tab(page, name).click()
    await expect(page.getByText('This screen needs a connection.')).toBeVisible()
    await expectAccessible(page)
    await page.getByRole('link', { name: 'Open vaccine proof' }).click()
    await isFor(page, 'Takumi')
  }
})

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
/** The service worker has saved the app. */
const isInstalled = (page: Page) =>
  page.evaluate(async () => void (await navigator.serviceWorker.ready))

test.describe('opened again with no connection', () => {
  test.use({ serviceWorkers: 'allow' })

  test('after one visit, any address opens', async ({ page, context, request }) => {
    const { takumi } = await seed(request)
    await page.goto('/proof')
    await isSaved(page)
    await isInstalled(page)
    await page.close()
    await context.setOffline(true)

    const again = await context.newPage()
    await again.goto('/')
    await expect(again.getByText('This screen needs a connection.')).toBeVisible()
    await again.goto('/proof')
    await expect(rabies(again)).toContainText('Tag numberT-Takumi')
    await isSaved(again)
    await button(again, 'Show rabies certificate').click()
    await expect(again.getByRole('dialog').getByRole('img')).toHaveCount(2)
    await expect(again.getByRole('dialog').getByRole('button', { name: 'Share original' })).toBeEnabled()
    await again.goto(`/documents/${takumi.file.id}`)
    await expect(again.getByRole('img')).toHaveCount(2)
    await again.goto('/no-such-page')
    await expect(heading(again)).toHaveText('Page not found')
    const loaded = await again.evaluate(async () => {
      await document.fonts.ready
      return [...document.fonts].some((font) => font.status === 'loaded')
    })
    expect(loaded).toBe(true)
  })

  test('signing in still reaches the server', async ({ page, request }) => {
    await seed(request)
    await page.goto('/')
    await isInstalled(page)
    await page.reload()
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true)
    await page.goto('/api/sign-in')
    // Only the server leads back to the app. The worker would have left the address as it was.
    await expect(page).toHaveURL('/')
    const missing = await page.goto('/api/no-such-thing')
    // Its own answer to a request that isn't the app's.
    expect(missing!.status()).toBe(410)
  })

  test('a new version waits until the old one is closed', async ({ browser }) => {
    const address = `http://localhost:${8100 + test.info().parallelIndex}`
    const folder = mkdtempSync(join(tmpdir(), 'pet-health-build-'))
    cpSync(fileURLToPath(new URL('../dist', import.meta.url)), folder, { recursive: true })
    const edit = (name: string, from: string | RegExp, to: string) => {
      const before = readFileSync(join(folder, name), 'utf8')
      expect(before).toMatch(from)
      writeFileSync(join(folder, name), before.replace(from, to))
    }
    const server = spawn(
      process.execPath,
      [fileURLToPath(new URL('server.mjs', import.meta.url)), new URL(address).port],
      { env: { ...process.env, FRONTEND_DIR: folder }, stdio: 'ignore' },
    )
    const stopped = new Promise((resolve) => server.once('exit', resolve))
    const context = await browser.newContext({ baseURL: address, serviceWorkers: 'allow' })
    try {
      const isUp = () => fetch(`${address}/healthz`).then((answer) => answer.ok, () => false)
      await expect.poll(isUp, { timeout: 15_000 }).toBe(true)
      const build = (page: Page) => page.locator('meta[name=build]')
      const page = await context.newPage()
      await page.goto('/setup')
      await isInstalled(page)
      await page.reload()
      await page.getByLabel('Name').fill('Takumi')

      edit('index.html', '</title>', '</title><meta name="build" content="2">')
      edit('sw.js', /"[0-9a-f]{16}"/, '"2222222222222222"')
      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        await registration.update()
      })
      const isWaiting = () =>
        page.evaluate(async () => (await navigator.serviceWorker.ready).waiting !== null)
      await expect.poll(isWaiting).toBe(true)
      await expect(page.getByLabel('Name')).toHaveValue('Takumi')
      await page.reload()
      await expect(build(page)).toHaveCount(0)
      await expect(page.getByLabel('Name')).toHaveValue('Takumi')

      await page.close()
      await expect
        .poll(async () => {
          const next = await context.newPage()
          await next.goto('/setup')
          const found = await build(next).count()
          await next.close()
          return found
        })
        .toBe(1)
    } finally {
      await context.close()
      server.kill('SIGTERM')
      await stopped
      rmSync(folder, { recursive: true, force: true })
    }
  })
})

test('a record left half filled can be continued after a restart', async ({ page, context, request }) => {
  const { takumi } = await seed(request)
  await page.goto(`/add?type=shot&pet=${takumi.pet.id}&item=${takumi.item.id}`)
  await page.getByLabel('Tag number').fill('T-9')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'half.pdf', mimeType: 'application/pdf', buffer: pdf() })
  const attached = (on: Page) => on.getByRole('group', { name: 'Paperwork' }).locator('strong')
  await expect(attached(page)).toHaveText('half.pdf')
  await page.close()

  const again = await context.newPage()
  await again.goto('/')
  const offer = again.getByRole('region', { name: 'You have an unfinished record' })
  await expect(offer).toBeVisible()
  await expectAccessible(again)
  await expectWellBuilt(again)
  // Until one is chosen it stays, also after looking around.
  await tab(again, 'Proof').click()
  await tab(again, 'Today').click()
  await button(again, 'Continue').click()
  await expect(again.getByLabel('Tag number')).toHaveValue('T-9')
  await expect(attached(again)).toHaveText('half.pdf')
  await button(again, 'Save vaccine').click()
  await expect(again.getByRole('status')).toHaveText('Rabies saved for Takumi')
  await tab(again, 'Today').click()
  await expect(offer).toHaveCount(0)
})

test('a record left half filled can be discarded', async ({ page, request }) => {
  const { takumi } = await seed(request)
  await page.goto(`/add?type=visit&pet=${takumi.pet.id}`)
  await page.getByLabel('Reason').fill('Checkup')
  await page.goto('/')
  await button(page, 'Discard').click()
  await expect(heading(page)).toBeFocused()
  await page.reload()
  await expect(heading(page)).not.toBeEmpty()
  await expect(button(page, 'Continue')).toHaveCount(0)
  await page.goto(`/add?type=visit&pet=${takumi.pet.id}`)
  await expect(page.getByLabel('Reason')).toHaveValue('')
})

test('a certificate opens offline with its pet', async ({ page, request }) => {
  const { takumi } = await seed(request)
  await page.goto('/proof')
  await isSaved(page)
  await page.route('**/api/**', (route) => route.abort())
  await page.goto(`/documents/${takumi.file.id}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Takumi.pdf')
  await expect(page.getByText('Takumi, 2 pages', { exact: true })).toBeVisible()
  await expect(page.getByRole('img')).toHaveCount(2)
  await expect(page.getByText(NOTE)).toBeVisible()
  await expectWellBuilt(page)
})
