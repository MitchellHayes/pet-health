import type { APIRequestContext, Locator, Page, Route } from '@playwright/test'

import type { CareEvent, CareItem, DocumentInfo } from '../src/types.ts'
import {
  addDocument,
  addDog,
  addEvent,
  addItem,
  addVisit,
  expect,
  expectAccessible,
  list,
  pdf,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'
import { expectWellBuilt } from './measure.ts'

test.beforeEach(({ request }) => reset(request))

const button = (page: Page | Locator, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const message = (page: Page) => page.getByRole('status')
const paperwork = (page: Page) => page.getByRole('group', { name: 'Paperwork' })
const events = (request: APIRequestContext) => list<CareEvent>(request, '/care-events')
const UPLOADS = '**/api/documents?*'

async function seed(request: APIRequestContext) {
  const day = await today(request)
  const takumi = await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  const rabies = await addItem(request, { dog_id: takumi.id, name: 'Rabies', is_rabies: true })
  const lyme = await addItem(request, { dog_id: takumi.id, name: 'Lyme' })
  return { day, takumi, enzo, rabies, lyme }
}

const open = (page: Page, item: CareItem) =>
  page.goto(`/add?type=${item.kind}&dog=${item.dog_id}&item=${item.id}`)

const pick = (page: Page, name = 'rabies.pdf', buffer = pdf(2)) =>
  page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/pdf', buffer })

const attached = (page: Page, name = 'rabies.pdf') =>
  expect(paperwork(page).locator('strong')).toHaveText(name)

const isPost = (route: Route) => route.request().method() === 'POST'

/** Whether the server still has it. */
async function isThere(request: APIRequestContext, { id }: { id: number }) {
  return (await request.get(`/api/documents/${id}`)).ok()
}

test('a vaccine is saved with a PDF, which opens from the history', async ({ page, request }) => {
  const { takumi, rabies } = await seed(request)
  await open(page, rabies)
  const chooser = page.waitForEvent('filechooser')
  await button(page, 'Add the paperwork Photo, scan or PDF').click()
  await (await chooser).setFiles({ name: 'rabies.pdf', mimeType: 'application/pdf', buffer: pdf(2) })
  await attached(page)
  await expect(paperwork(page).locator('img')).toBeVisible()

  // Over the form, which is still there afterwards.
  await field(page, 'Tag number').fill('T-1')
  await button(page, 'View').click()
  const viewer = page.getByRole('dialog', { name: 'rabies.pdf' })
  await expect(viewer.getByRole('img')).toHaveCount(2)
  await button(viewer, 'Close').click()
  await expect(button(page, 'View')).toBeFocused()
  await expect(field(page, 'Tag number')).toHaveValue('T-1')

  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  await page.getByRole('link', { name: 'Paperwork for Rabies' }).click()

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('rabies.pdf')
  await expect(page.getByRole('img')).toHaveCount(2)
  const width = await page.getByAltText('Page 2 of rabies.pdf').evaluate((img: HTMLImageElement) => img.naturalWidth)
  expect(width).toBeGreaterThan(1000)
  await page.getByRole('link', { name: 'Back to the dog' }).click()
  await expect(page).toHaveURL(`/dogs/${takumi.id}`)
})

test('a visit is saved with a file too', async ({ page, request }) => {
  const { takumi } = await seed(request)
  await page.goto(`/add?type=visit&dog=${takumi.id}`)
  await pick(page, 'visit.pdf')
  await attached(page, 'visit.pdf')
  await button(page, 'Save visit').click()

  await expect(page.getByRole('link', { name: 'Paperwork for Visit' })).toBeVisible()
})

test('the original is shared under its own name, or downloaded', async ({ page, request }) => {
  const { takumi } = await seed(request)
  const file = await addDocument(request, takumi.id, 'Zoë "1".pdf', pdf(14))
  const shared: unknown[] = []
  await page.exposeFunction('noteShare', (files: unknown) => shared.push(files))
  await page.goto(`/documents/${file.id}`)
  await expect(page.getByText('Showing 10 of 14 pages')).toBeVisible()
  await expect(page.getByRole('img')).toHaveCount(10)

  await page.evaluate(() =>
    Object.assign(navigator, {
      canShare: () => true,
      share: ({ files }: { files: File[] }) =>
        (window as unknown as { noteShare(files: unknown): Promise<void> }).noteShare(
          files.map(({ name, size, type }) => ({ name, size, type })),
        ),
    }),
  )
  await button(page, 'Share original').click()
  await expect.poll(() => shared).toEqual([
    [{ name: 'Zoë "1".pdf', size: file.size, type: 'application/pdf' }],
  ])

  await page.evaluate(() => Object.assign(navigator, { canShare: undefined }))
  const download = page.waitForEvent('download')
  await button(page, 'Share original').click()
  expect((await download).suggestedFilename()).toMatch(/^Zoë .*\.pdf$/)
})

test('loading the page again keeps the file, and so does signing in', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await pick(page)
  await attached(page)
  await page.reload()
  await attached(page)

  await page.route('**/api/care-events', (route) =>
    isPost(route) ? route.fulfill({ status: 401, json: { detail: 'No' } }) : route.continue(),
  )
  await button(page, 'Save vaccine').click()
  await expect(button(page, 'Sign in again')).toBeVisible()
  await page.unroute('**/api/care-events')
  await button(page, 'Sign in again').click()
  await attached(page)
  await button(page, 'Save vaccine').click()

  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await events(request)).toMatchObject([{ document: { original_name: 'rabies.pdf', uses: 1 } }])
})

test('an upload whose answer is lost can be tried again, and links one file', async ({ page, request }) => {
  const { takumi, rabies } = await seed(request)
  let tries = 0
  await page.route(UPLOADS, async (route) => {
    if (!isPost(route) || tries++ > 0) return route.continue()
    await route.fetch()
    await route.abort()
  })
  await open(page, rabies)
  await field(page, 'Tag number').fill('T-1')
  await pick(page)
  await expect(paperwork(page).getByRole('alert')).toContainText("rabies.pdf wasn't attached. Can't reach the server")
  await expect(field(page, 'Tag number')).toHaveValue('T-1')

  await button(page, 'Try again').click()
  await attached(page)
  await button(page, 'Save vaccine').click()

  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await list(request, `/documents?dog_id=${takumi.id}`)).toHaveLength(1)
})

test('a session that expires during an upload asks to sign in', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await expect(button(page, 'Add the paperwork Photo, scan or PDF')).toBeVisible()
  // As from Cloudflare: the upload is sent to another site, which looks like no connection.
  await page.route(UPLOADS, (route) => (isPost(route) ? route.abort() : route.continue()))
  await page.route('**/api/me', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await pick(page)

  await expect(button(page, 'Sign in again')).toBeVisible()
  await expect(paperwork(page).getByRole('alert')).toContainText('Sign in again, then attach it once more.')
  await expect(button(page, 'Try again')).toHaveCount(0)
})

test('saving waits for an upload, which can be cancelled', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await page.route(UPLOADS, (route) => (isPost(route) ? undefined : route.continue()))
  await pick(page)
  await expect(page.getByRole('progressbar', { name: 'Uploading rabies.pdf' })).toBeVisible()
  await expect(button(page, 'Save vaccine')).toBeDisabled()
  await expectAccessible(page)
  await expectWellBuilt(page)

  await button(page, 'Cancel').click()
  await expect(button(page, 'Add the paperwork Photo, scan or PDF')).toBeVisible()
  await expect(button(page, 'Save vaccine')).toBeEnabled()
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await events(request)).toMatchObject([{ document: null }])
})

test('a file that is refused, or too big to send', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await pick(page, 'rabies.pdf', Buffer.from('<!doctype html>'))
  await expect(paperwork(page).getByRole('alert')).toHaveText(
    "rabies.pdf wasn't attached. Use a PDF, JPEG, PNG or HEIC file",
  )
  await expect(button(page, 'Try again')).toHaveCount(0)
  await expectAccessible(page)
  await expectWellBuilt(page)

  let sent = 0
  await page.route(UPLOADS, (route) => {
    if (isPost(route)) sent++
    return route.continue()
  })
  await pick(page, 'big.pdf', Buffer.alloc(25 * 1024 * 1024 + 1))
  await expect(paperwork(page).getByRole('alert')).toHaveText("big.pdf wasn't attached. Files can be up to 25 MB")
  expect(sent).toBe(0)
})

test('an attached file is accessible, also while choosing another', async ({ page, request }) => {
  const { day, takumi, rabies } = await seed(request)
  const file = await addDocument(request, takumi.id, `${'long-name-'.repeat(20)}.pdf`)
  await addVisit(request, { dog_id: takumi.id, visited_on: day, document_id: file.id })
  await open(page, rabies)
  await button(page, 'Use a file already uploaded').click()
  await expect(paperwork(page).getByRole('listitem')).toHaveCount(1)
  await expectAccessible(page)
  await expectWellBuilt(page)

  await paperwork(page).getByRole('listitem').getByRole('button').click()
  await expect(button(page, `Remove ${file.original_name}`)).toBeVisible()
  await expectAccessible(page)
  await expectWellBuilt(page)

  await button(page, 'View').click()
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible()
  await expectAccessible(page)
})

test('a second vaccine uses the same file, and Undo leaves it', async ({ page, request }) => {
  const { day, takumi, rabies, lyme } = await seed(request)
  const file = await addDocument(request, takumi.id)
  await addEvent(request, { care_item_id: rabies.id, given_on: day, document_id: file.id })
  let uploads = 0
  await page.route(UPLOADS, (route) => {
    if (isPost(route)) uploads++
    return route.continue()
  })
  await open(page, lyme)
  await button(page, 'Use a file already uploaded').click()
  await paperwork(page).getByRole('button', { name: /^rabies\.pdf/ }).click()
  await attached(page)
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Lyme saved for Takumi')
  expect((await events(request)).map((each) => each.document_id)).toEqual([file.id, file.id])
  expect(uploads).toBe(0)

  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: Lyme for Takumi.')
  expect(await events(request)).toMatchObject([{ document: { id: file.id, uses: 1 } }])
})

test('Undo deletes a file that was uploaded with the record', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await pick(page)
  await attached(page)
  await button(page, 'Save vaccine').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  const [{ document }] = await events(request)

  await button(page, 'Undo').click()
  await expect(message(page)).toHaveText('Undone: Rabies for Takumi.')
  expect(await isThere(request, document!)).toBe(false)
})

test('switching dog takes the file off, and says so', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await pick(page)
  await attached(page)
  await button(page, 'Enzo').click()

  await expect(message(page)).toHaveText(
    'The attached file was removed, because it belongs to the other dog.',
  )
  await expect(button(page, 'Add the paperwork Photo, scan or PDF')).toBeVisible()
})

test('replacing and removing the file of a saved record', async ({ page, request }) => {
  const { day, takumi, rabies } = await seed(request)
  const old = await addDocument(request, takumi.id, 'old.pdf')
  const event = await addEvent(request, { care_item_id: rabies.id, given_on: day, document_id: old.id })
  await page.goto(`/events/${event.id}`)
  await attached(page, 'old.pdf')
  await button(page, 'Remove old.pdf').click()
  // What was pressed is gone, and focus is on what can be done next.
  await expect(button(page, 'Add the paperwork Photo, scan or PDF')).toBeFocused()
  await pick(page, 'new.pdf')
  await attached(page, 'new.pdf')
  // Nothing changes until the form is saved.
  expect(await isThere(request, old)).toBe(true)
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await isThere(request, old)).toBe(false)
  const [{ document }] = await events(request)
  expect(document).toMatchObject({ original_name: 'new.pdf' })

  await page.goto(`/events/${event.id}`)
  await button(page, 'Remove new.pdf').click()
  await button(page, 'Save').click()
  await expect(message(page)).toHaveText('Rabies saved for Takumi')
  expect(await events(request)).toMatchObject([{ document: null }])
  expect(await isThere(request, document!)).toBe(false)
})

test.describe('deleting a record that has a file', () => {
  async function ask(page: Page, request: APIRequestContext) {
    const { day, takumi, rabies } = await seed(request)
    const file = await addDocument(request, takumi.id)
    const event = await addEvent(request, { care_item_id: rabies.id, given_on: day, document_id: file.id })
    await page.goto(`/events/${event.id}`)
    await button(page, 'Delete record').click()
    const dialog = page.getByRole('dialog', { name: 'Delete its paperwork too?' })
    await expect(dialog).toContainText('It has a file, rabies.pdf.')
    return { dialog, file }
  }

  test('both', async ({ page, request }) => {
    const { dialog, file } = await ask(page, request)
    await expectAccessible(page)
    await expectWellBuilt(page)
    await button(dialog, 'Delete both').click()
    await expect(message(page)).toHaveText('Deleted Rabies for Takumi')
    expect(await events(request)).toEqual([])
    expect(await isThere(request, file)).toBe(false)
    await expect(page.getByRole('region', { name: 'Other paperwork' })).toHaveCount(0)
  })

  test('neither', async ({ page, request }) => {
    const { dialog, file } = await ask(page, request)
    await button(dialog, 'Cancel').click()
    await expect(dialog).toHaveCount(0)
    expect(await events(request)).toMatchObject([{ document_id: file.id }])
  })

  test('only the record, and the file later', async ({ page, request }) => {
    const { dialog, file } = await ask(page, request)
    await button(dialog, 'Keep the paperwork').click()
    await expect(message(page)).toHaveText('Deleted Rabies for Takumi')
    expect(await events(request)).toEqual([])

    const kept = page.getByRole('region', { name: 'Other paperwork' })
    await expectAccessible(page)
    await kept.getByRole('link', { name: /^View rabies\.pdf/ }).click()
    await expect(page.getByRole('img')).toBeVisible()
    await page.goBack()
    await button(kept, 'Delete rabies.pdf').click()
    await button(page.getByRole('dialog', { name: 'Delete this file?' }), 'Delete').click()
    await expect(message(page)).toHaveText('Deleted rabies.pdf')
    await expect(kept).toHaveCount(0)
    expect(await isThere(request, file)).toBe(false)
  })

  test('that others have too', async ({ page, request }) => {
    const { day, takumi, rabies, lyme } = await seed(request)
    const file = await addDocument(request, takumi.id)
    const common = { given_on: day, document_id: file.id }
    const event = await addEvent(request, { care_item_id: rabies.id, ...common })
    await addEvent(request, { care_item_id: lyme.id, ...common })
    await addEvent(request, { care_item_id: lyme.id, ...common, given_on: shift(day, -9) })
    await page.goto(`/events/${event.id}`)
    await button(page, 'Delete record').click()
    const dialog = page.getByRole('dialog', { name: 'Delete this record?' })
    await expect(dialog).toContainText('Its paperwork stays on 2 other records.')
    await button(dialog, 'Delete').click()
    await expect(message(page)).toHaveText('Deleted Rabies for Takumi')
    expect((await (await request.get(`/api/documents/${file.id}`)).json()) as DocumentInfo).toMatchObject({
      uses: 2,
    })
  })
})

test('a page that will not load can be tried again', async ({ page, request }) => {
  const { takumi } = await seed(request)
  const file = await addDocument(request, takumi.id)
  await page.route('**/pages/1', (route) => route.abort())
  await page.goto(`/documents/${file.id}`)
  await expect(page.getByRole('alert')).toContainText("Couldn't show page 1")
  await page.unroute('**/pages/1')
  await button(page, 'Try again').click()
  await expect(page.getByRole('img')).toBeVisible()
})

test('a file that is gone', async ({ page, request }) => {
  await seed(request)
  await page.goto('/documents/9999')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That file no longer exists')
})

test('saving is the only filled button, whatever state the file is in', async ({ page, request }) => {
  const { rabies } = await seed(request)
  /** The buttons with the main button's background, which a disabled one keeps. */
  const filled = () =>
    page.locator('main :is(button, a)').evaluateAll((all) => {
      const color = getComputedStyle(document.querySelector('button[type=submit]')!).backgroundColor
      return all.filter((each) => getComputedStyle(each).backgroundColor === color).map((each) => each.textContent)
    })
  await open(page, rabies)
  await expect(button(page, 'Add the paperwork Photo, scan or PDF')).toBeVisible()
  expect(await filled()).toEqual(['Save vaccine'])

  let lose = () => {}
  const held = new Promise<void>((resolve) => (lose = resolve))
  await page.route('**/api/documents?dog_id=*&name=*', async (route) => {
    await held
    await route.abort()
  })
  await pick(page, 'rabies.pdf')
  await expect(page.getByRole('progressbar')).toBeVisible()
  expect(await filled()).toEqual(['Save vaccine'])
  lose()
  await expect(button(page, 'Try again')).toBeVisible()
  expect(await filled()).toEqual(['Save vaccine'])

  await page.unroute('**/api/documents?dog_id=*&name=*')
  await button(page, 'Try again').click()
  await attached(page, 'rabies.pdf')
  expect(await filled()).toEqual(['Save vaccine'])
})

test('a file opens under its name, with its dog and length, and no tab bar', async ({ page, request }) => {
  const { takumi } = await seed(request)
  const one = await addDocument(request, takumi.id, 'one.pdf')
  const two = await addDocument(request, takumi.id, 'two.pdf', pdf(2, 'Vaccine history'))
  const tabs = page.getByRole('navigation', { name: 'Main' })
  await page.goto(`/documents/${one.id}`)
  await expect(page.getByText('Takumi, 1 page', { exact: true })).toBeVisible()
  await expect(tabs).toHaveCount(0)
  await page.goto(`/documents/${two.id}`)
  await expect(page.getByText('Takumi, 2 pages', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Back to the dog' }).click()
  await expect(page).toHaveURL(`/dogs/${takumi.id}`)
  await expect(tabs).toBeVisible()

  // The name comes from elsewhere, and a file is worth showing without it.
  await page.route('**/api/today', (route) => route.fulfill({ status: 500, json: {} }))
  await page.route('**/api/dogs', (route) => route.fulfill({ status: 500, json: {} }))
  await page.evaluate(() => caches.keys().then((all) => Promise.all(all.map((each) => caches.delete(each)))))
  await page.goto(`/documents/${two.id}`)
  await expect(page.getByText('2 pages', { exact: true })).toBeVisible()
})

test('logging from a file is its only filled button, also when parts of it do not load', async ({ page, request }) => {
  const { takumi } = await seed(request)
  const file = await addDocument(request, takumi.id)
  await page.route('**/pages/1', (route) => route.abort())
  await page.route('**/file', (route) => route.abort())
  await page.goto(`/documents/${file.id}`)
  await expect(page.getByRole('alert')).toHaveCount(2)
  const filled = await page.locator('main :is(button, a)').evaluateAll((all) => {
    const color = getComputedStyle(all.find((each) => each.textContent!.startsWith('Log vaccines'))!).backgroundColor
    return all.filter((each) => getComputedStyle(each).backgroundColor === color).map((each) => each.textContent)
  })
  expect(filled).toEqual(['Log vaccines from this page'])
  await expectAccessible(page)
  await expectWellBuilt(page)
})

test('the larger page fills the width of its sheet, with Close in reach', async ({ page, request }) => {
  const { rabies } = await seed(request)
  await open(page, rabies)
  await pick(page, 'rabies.pdf')
  await attached(page, 'rabies.pdf')
  await button(page, 'View').click()
  const sheet = page.getByRole('dialog', { name: 'rabies.pdf' })
  const picture = (await sheet.getByRole('img').first().boundingBox())!
  const around = (await sheet.boundingBox())!
  expect(picture.width).toBeCloseTo(around.width, 0)
  // Wider than the page is on a screen of its own, with 20px on each side.
  expect(picture.width).toBeGreaterThan(350)
  await sheet.evaluate((element) => (element.scrollTop = element.scrollHeight))
  await button(sheet, 'Close').click({ trial: true })
  await expectAccessible(page)
  await expectWellBuilt(page)
})
