import type { APIRequestContext, Page } from '@playwright/test'

import type { Dog } from '../src/types.ts'
import {
  addDocument,
  addDog,
  addEvent,
  addItem,
  expect,
  expectAccessible,
  pdf,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'
import { seedLong } from './longNames.ts'
import { expectWellBuilt } from './measure.ts'

test.beforeEach(({ request }) => reset(request))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const rabies = (page: Page) => page.getByRole('region', { name: 'Rabies' })
const isFor = (page: Page, dog: string) => expect(heading(page)).toHaveText(`${dog}, vaccine proof`)
const others = (page: Page) => page.getByRole('navigation', { name: 'Choose a dog' })
const header = (page: Page) => page.locator('.proof-header')
const row = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Other vaccines' }).getByRole('listitem').filter({ hasText: name })

/** `Oct 14, 2029` */
const said = (day: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(day))

type State = { given?: number; due?: number }

/** A vaccine given and due so many days from today. */
async function vaccine(request: APIRequestContext, dog: Dog, name: string, { given, due }: State) {
  const day = await today(request)
  const next = due === undefined ? null : shift(day, due)
  const fields = { dog_id: dog.id, name, is_rabies: name === 'Rabies' }
  if (given === undefined) return addItem(request, { ...fields, initial_next_due: next })
  const item = await addItem(request, fields)
  await addEvent(request, {
    care_item_id: item.id,
    given_on: shift(day, given),
    next_due_as_printed: next,
  })
  return item
}

const STATES: [name: string, state: State, mark: string, words: (due: string) => string, row: (due: string) => string][] = [
  ['current', { given: -5, due: 200 }, 'current', (due) => `Rabies is current until ${due}`, (due) => `Until ${due}`],
  ['due soon', { given: -5, due: 9 }, 'due_soon', (due) => `Rabies is current until ${due}`, (due) => `Until ${due}`],
  ['due today', { given: -5, due: 0 }, 'due_soon', () => 'Rabies is due today', () => 'Due today'],
  ['past due', { given: -90, due: -1 }, 'overdue', (due) => `Rabies expired on ${due}`, (due) => `Expired ${due}`],
  ['given, with no date', { given: -5 }, 'date_needed', () => 'Rabies has no due date', () => 'Date needed'],
  ['never given', { due: 60 }, 'not_given', (due) => `No rabies vaccine yet Due ${due}`, () => 'No record'],
  ['never given, past due', { due: -4 }, 'not_given', (due) => `No rabies vaccine yet Was due ${due}`, () => 'No record'],
  ['never given, with no date', {}, 'not_given', () => 'No rabies vaccine yet', () => 'No record'],
]

for (const [name, state, mark, words, other] of STATES) {
  test(`${name}, in words and with a mark`, async ({ page, request }) => {
    const dog = await addDog(request)
    await vaccine(request, dog, 'Rabies', state)
    await vaccine(request, dog, 'Lyme', state)
    const due = said(shift(await today(request), state.due ?? 0))
    await page.goto(`/proof/${dog.id}`)

    await expect(rabies(page).locator('.rabies p').first()).toHaveText(words(due))
    await expect(rabies(page).locator(`.status-mark.${mark}`)).toBeVisible()
    await expect(row(page, 'Lyme').locator('.status-words')).toHaveText(other(due))
    await expect(row(page, 'Lyme').locator(`.status-mark.${mark}`)).toBeVisible()
    await expectAccessible(page)
  })
}

test('with nothing tracked it says so', async ({ page, request }) => {
  const dog = await addDog(request)
  await page.goto(`/proof/${dog.id}`)
  await expect(rabies(page)).toContainText("Rabies isn't tracked")
  await expect(page.getByText('None are tracked')).toBeVisible()
  await expectAccessible(page)
})

test('two rabies events on one day show both tags and certificates', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const { id: care_item_id } = await addItem(request, { dog_id: dog.id, name: 'Rabies', is_rabies: true })
  const files = [
    await addDocument(request, dog.id, 'first.pdf', pdf(1, 'First')),
    await addDocument(request, dog.id, 'second.pdf', pdf(2, 'Second')),
  ]
  for (const [index, tag_number] of ['T-1', 'T-2'].entries()) {
    const next_due_as_printed = shift(day, 700 + index)
    const document_id = files[index].id
    await addEvent(request, { care_item_id, given_on: day, tag_number, next_due_as_printed, document_id })
  }
  await addEvent(request, { care_item_id, given_on: day, tag_number: 'T-3' })
  await page.goto(`/proof/${dog.id}`)

  // The earliest is the one to act on.
  await expect(rabies(page)).toContainText(said(shift(day, 700)))
  for (const tag of ['T-1', 'T-2', 'T-3']) {
    await expect(rabies(page).getByText(`Given ${said(day)}. Tag: ${tag}`)).toBeVisible()
  }
  await expect(page.getByText('No certificate attached for tag T-3')).toBeVisible()
  await button(page, 'Show rabies certificate for tag T-2').click()
  const viewer = page.getByRole('dialog', { name: 'second.pdf' })
  await expect(viewer.getByRole('img')).toHaveCount(2)
  await expect(viewer.getByRole('button', { name: 'Share original' })).toBeEnabled()
  await expectAccessible(page)
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(button(page, 'Show rabies certificate for tag T-1')).toBeVisible()
})

test('a missing certificate can be added from here', async ({ page, request }) => {
  const dog = await addDog(request)
  await vaccine(request, dog, 'Rabies', { given: -5, due: 300 })
  await page.goto(`/proof/${dog.id}`)
  await expect(page.getByText('No certificate attached')).toBeVisible()
  await expect(button(page, 'Show rabies certificate')).toHaveCount(0)
  await page.getByRole('link', { name: 'Add it' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'rabies.pdf', mimeType: 'application/pdf', buffer: pdf() })
  await expect(page.getByRole('group', { name: 'Paperwork' }).locator('strong')).toHaveText('rabies.pdf')
  await page.getByRole('button', { name: /^Save/ }).click()
  await page.getByRole('link', { name: 'Vaccine proof' }).click()
  await expect(button(page, 'Show rabies certificate')).toBeVisible()
})

for (const [theme, page_, bar, chosen, header_, text] of [
  ['light', 'rgb(255, 255, 255)', 'rgb(227, 233, 230)', 'rgb(255, 255, 255)', 'rgb(255, 179, 107)', 'rgb(20, 32, 30)'],
  ['dark', 'rgb(0, 0, 0)', 'rgb(17, 23, 22)', 'rgb(35, 45, 43)', 'rgb(74, 49, 21)', 'rgb(240, 244, 242)'],
] as const) {
  test(`it is ${theme} when the app is`, async ({ page, request }) => {
    await addDog(request)
    // The choice in the app wins over the phone's.
    await page.emulateMedia({ colorScheme: theme === 'light' ? 'dark' : 'light' })
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme)
    await page.goto('/proof')
    await isFor(page, 'Takumi')
    await expect(page.locator('body')).toHaveCSS('background-color', page_)
    await expect(page.locator('.tabs')).toHaveCSS('background-color', bar)
    await expect(page.locator('.tabs [aria-current]')).toHaveCSS('background-color', chosen)
    await expect(header(page)).toHaveCSS('background-color', header_)
    await expect(heading(page)).toHaveCSS('color', text)
  })
}

test('it opens on the dog that was shown last', async ({ page, request }) => {
  await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  await page.goto('/proof')
  await isFor(page, 'Takumi')
  await others(page).getByRole('link', { name: 'Switch to Enzo' }).click()
  await isFor(page, 'Enzo')
  await expect(rabies(page)).toBeVisible()
  await page.goto('/proof')
  await expect(page).toHaveURL(`/proof/${enzo.id}`)
})

test('the name of the other dog leads to it, and Back leaves proof', async ({ page, request }) => {
  await addDog(request)
  await addDog(request, { name: 'Enzo' })
  await page.goto('/')
  await page.getByRole('link', { name: 'Proof' }).click()
  await isFor(page, 'Takumi')
  await others(page).getByRole('link', { name: 'Switch to Enzo', exact: true }).click()
  await isFor(page, 'Enzo')
  await expect(heading(page)).toBeFocused()
  await expect(page).toHaveTitle('Enzo, vaccine proof · Pet health')
  await expect(others(page).getByRole('link')).toHaveText(['Takumi'])
  await page.goBack()
  await expect(page).toHaveURL('/')
})

test('with one dog there is nothing to choose', async ({ page, request }) => {
  await addDog(request)
  await page.goto('/proof')
  await isFor(page, 'Takumi')
  await expect(others(page)).toHaveCount(0)
})

test("the header is in the dog's color, up to the edges", async ({ page, request }) => {
  for (const [name, color] of [
    ['Takumi', 'rgb(255, 179, 107)'],
    ['Enzo', 'rgb(217, 181, 162)'],
    ['Momo', 'rgb(213, 235, 231)'],
  ]) {
    const dog = await addDog(request, { name })
    await page.goto(`/proof/${dog.id}`)
    await isFor(page, name)
    await expect(header(page)).toHaveCSS('background-color', color)
    await expect(header(page)).toContainText('Mixed, male')
    expect(await header(page).boundingBox()).toMatchObject({ x: 0, y: 0, width: 390 })
    await expectAccessible(page)
  }
})

test("a dog whose proof is still loading never shows another dog's", async ({ page, request }) => {
  const dog = await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  await vaccine(request, dog, 'Lyme', { given: -5, due: 200 })
  // Nothing is saved on the phone, so the answer is all there is.
  await page.route('**/vaccine-summary.pdf', (route) => route.abort())
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(`**/dogs/${enzo.id}/vaccine-proof`, async (route) => {
    await held
    await route.continue()
  })
  await page.goto(`/proof/${dog.id}`)
  await expect(row(page, 'Lyme')).toBeVisible()
  await others(page).getByRole('link', { name: 'Switch to Enzo' }).click()
  await isFor(page, 'Enzo')
  await expect(page.getByText('Lyme')).toHaveCount(0)
  await expect(rabies(page)).toHaveCount(0)
  release()
  await expect(rabies(page)).toContainText("Rabies isn't tracked")
})

test('that it is saved is announced, in the element that was there before', async ({ page, request }) => {
  await addDog(request)
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/vaccine-summary.pdf', async (route) => {
    await held
    await route.continue()
  })
  await page.goto('/proof')
  const live = header(page).locator('[aria-live=polite]')
  await expect(live).toHaveText('Saving for offline…')
  await live.evaluate((element) => Object.assign(element, { wasThere: true }))
  release()
  await expect(live).toContainText('Saved offline, updated')
  expect(await live.evaluate((element) => 'wasThere' in element)).toBe(true)
})

test('an error stands out from the white page', async ({ page, request }) => {
  const dog = await addDog(request)
  await page.route('**/vaccine-proof', (route) => route.abort())
  await page.goto(`/proof/${dog.id}`)
  await isFor(page, 'Takumi')
  await expect(page.locator('.card', { has: page.getByRole('alert') })).toHaveCSS(
    'background-color',
    'rgb(227, 233, 230)',
  )
  await expectAccessible(page)
  await expectWellBuilt(page)
})

test('the summary is shared, or downloaded', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  await page.goto(`/proof/${dog.id}`)
  // Once a new copy is saved, the summary is read again. A click in that moment would be lost.
  await page.waitForLoadState('networkidle')
  const download = page.waitForEvent('download')
  await button(page, 'Share vaccine summary').click()
  expect((await download).suggestedFilename()).toBe(`Takumi vaccine summary ${day}.pdf`)
})

test('a dog that is gone says so, and with no dogs there is setup', async ({ page, request }) => {
  await addDog(request)
  await page.goto('/proof/999999')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That dog no longer exists')
  await reset(request)
  await page.goto('/proof')
  await expect(page).toHaveURL('/setup')
})

test('it is well built, with the longest names and with the usual ones', async ({ page, request }) => {
  const long = await seedLong(request)
  await page.goto(`/proof/${long.dog.id}`)
  await expect(button(page, 'Share vaccine summary')).toBeEnabled()
  await expectAccessible(page)
  await expectWellBuilt(page)

  await reset(request)
  const dog = await addDog(request)
  await addDog(request, { name: 'Enzo' })
  const item = await vaccine(request, dog, 'Rabies', { given: -5, due: 900 })
  const file = await addDocument(request, dog.id)
  const given_on = await today(request)
  const next_due_as_printed = shift(given_on, 900)
  await addEvent(request, { care_item_id: item.id, given_on, next_due_as_printed, tag_number: '00-000', document_id: file.id })
  await vaccine(request, dog, 'DHPP', { given: -5, due: 300 })
  const bordetella = await vaccine(request, dog, 'Bordetella', { given: -400, due: -6 })
  await addEvent(request, { care_item_id: bordetella.id, given_on: shift(given_on, -380), next_due_as_printed: shift(given_on, -6), document_id: file.id })
  await vaccine(request, dog, 'Leptospirosis', {})
  await page.goto(`/proof/${dog.id}`)
  await expect(button(page, 'Share vaccine summary')).toBeEnabled()
  await page.setViewportSize({ width: 390, height: 1000 })
  await page.screenshot({ path: test.info().outputPath('proof.png') })
  await expectAccessible(page)
  await expectWellBuilt(page)
})
