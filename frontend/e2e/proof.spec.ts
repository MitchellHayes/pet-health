import type { APIRequestContext, Page } from '@playwright/test'

import type { Pet } from '../src/types.ts'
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
import { seedLong } from './longNames.ts'
import { expectWellBuilt } from './measure.ts'

test.beforeEach(({ request }) => reset(request))

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const rabies = (page: Page) => page.getByRole('region', { name: 'Rabies' })
const isFor = (page: Page, pet: string) => expect(heading(page)).toHaveText(`${pet}, vaccine proof`)
/** When it was given and its tag number, for each record. */
const record = (page: Page) => rabies(page).locator('dl')
const others = (page: Page) => page.getByRole('navigation', { name: 'Choose a pet' })
const header = (page: Page) => page.locator('.proof-header')
const row = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Other vaccines' }).getByRole('listitem').filter({ hasText: name })

/** `Oct 14, 2029` */
const said = (day: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(day))

/** The names of the filled buttons, of which a screen has one at most. */
const filled = (page: Page) =>
  page.locator('main :is(a, button)').evaluateAll((all) =>
    all
      .filter((each) => getComputedStyle(each).backgroundColor === 'rgb(20, 32, 30)')
      .map((each) => each.textContent),
  )

type State = { given?: number; due?: number }

/** A vaccine given and due so many days from today. */
async function vaccine(request: APIRequestContext, pet: Pet, name: string, { given, due }: State) {
  const day = await today(request)
  const next = due === undefined ? null : shift(day, due)
  const fields = { pet_id: pet.id, name, is_rabies: name === 'Rabies' }
  if (given === undefined) return addItem(request, { ...fields, initial_next_due: next })
  const item = await addItem(request, fields)
  await addEvent(request, {
    care_item_id: item.id,
    given_on: shift(day, given),
    next_due_as_printed: next,
  })
  return item
}

const STATES: [name: string, state: State, mark: string, words: (due: string) => string, row: (due: string) => string, isRed?: boolean][] = [
  ['current', { given: -5, due: 200 }, 'current', (due) => `Rabies is current until ${due}`, (due) => `Until ${due}`],
  ['due soon', { given: -5, due: 9 }, 'due_soon', (due) => `Rabies is current until ${due}`, (due) => `Until ${due}`],
  ['due today', { given: -5, due: 0 }, 'due_soon', () => 'Rabies is due today', () => 'Due today'],
  ['past due', { given: -90, due: -1 }, 'overdue', (due) => `Rabies expired on ${due}`, (due) => `Expired ${due}`, true],
  ['given, with no date', { given: -5 }, 'date_needed', () => 'Rabies has no due date', () => 'Date needed'],
  ['never given', { due: 60 }, 'not_given', (due) => `No rabies vaccine yet Due ${due}`, () => 'No record'],
  ['never given, past due', { due: -4 }, 'not_given', (due) => `No rabies vaccine yet Was due ${due}`, () => 'No record', true],
  ['never given, with no date', {}, 'not_given', () => 'No rabies vaccine yet', () => 'No record'],
]

for (const [name, state, mark, words, other, isRed = false] of STATES) {
  test(`${name}, in words and with a mark`, async ({ page, request }) => {
    const pet = await addPet(request)
    await vaccine(request, pet, 'Rabies', state)
    await vaccine(request, pet, 'Lyme', state)
    const due = said(shift(await today(request), state.due ?? 0))
    await page.goto(`/proof/${pet.id}`)

    await expect(rabies(page).locator('.rabies p').first()).toHaveText(words(due))
    await expect(rabies(page).locator(`.status-mark.${mark}`)).toBeVisible()
    const large = rabies(page).locator('.rabies-main')
    await expect(large).toHaveCSS('color', isRed ? 'rgb(163, 32, 15)' : 'rgb(20, 32, 30)')
    await expect(large).toHaveCSS('font-size', state.due === undefined || state.given === undefined ? '44px' : '54px')
    // Only what has expired is red.
    if (state.given !== undefined) {
      await expect(record(page).locator('dd').first()).toHaveCSS('color', 'rgb(20, 32, 30)')
      await expect(page.getByText('No certificate attached')).toHaveCSS('color', 'rgb(20, 32, 30)')
    }
    await expect(row(page, 'Lyme').locator('.status-words')).toHaveText(other(due))
    await expect(row(page, 'Lyme').locator(`.status-mark.${mark}`)).toBeVisible()
    await expectAccessible(page)
  })
}

test('with nothing tracked it says so', async ({ page, request }) => {
  const pet = await addPet(request)
  await page.goto(`/proof/${pet.id}`)
  await expect(rabies(page)).toContainText("Rabies isn't tracked")
  await expect(page.getByText('None are tracked')).toBeVisible()
  await expectAccessible(page)
})

test('two rabies events on one day show both tags and certificates', async ({ page, request }) => {
  const day = await today(request)
  const pet = await addPet(request)
  const { id: care_item_id } = await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
  const files = [
    await addDocument(request, pet.id, 'first.pdf', pdf(1, 'First')),
    await addDocument(request, pet.id, 'second.pdf', pdf(2, 'Second')),
  ]
  for (const [index, tag_number] of ['T-1', 'T-2'].entries()) {
    const next_due_as_printed = shift(day, 700 + index)
    const document_id = files[index].id
    await addEvent(request, { care_item_id, given_on: day, tag_number, next_due_as_printed, document_id })
  }
  await addEvent(request, { care_item_id, given_on: day, tag_number: 'T-3' })
  await page.goto(`/proof/${pet.id}`)

  // The earliest is the one to act on.
  await expect(rabies(page)).toContainText(said(shift(day, 700)))
  for (const tag of ['T-1', 'T-2', 'T-3']) {
    await expect(record(page).filter({ hasText: tag })).toHaveText(`Given${said(day)}Tag number${tag}`)
  }
  await expect(page.getByText('No certificate attached for tag T-3')).toBeVisible()
  // They matter as much as each other.
  expect(await filled(page)).toEqual([])
  await button(page, 'Show rabies certificate for tag T-2').click()
  const viewer = page.getByRole('dialog', { name: 'second.pdf' })
  await expect(viewer.getByRole('img')).toHaveCount(2)
  await expect(viewer.getByRole('button', { name: 'Share original' })).toBeEnabled()
  await expectAccessible(page)
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(button(page, 'Show rabies certificate for tag T-1')).toBeVisible()
})

test('one certificate has the filled button, and a missing tag number is said', async ({ page, request }) => {
  const day = await today(request)
  const pet = await addPet(request)
  const { id: care_item_id } = await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
  const old = await addDocument(request, pet.id, 'old.pdf', pdf(1, 'Old'))
  await addEvent(request, { care_item_id, given_on: shift(day, -400), tag_number: 'T-OLD', document_id: old.id })
  const file = await addDocument(request, pet.id)
  await addEvent(request, { care_item_id, given_on: day, document_id: file.id })
  await page.goto(`/proof/${pet.id}`)
  await expect(page.getByText(/^Saved offline/)).toBeVisible()
  // The one before it is history.
  await expect(record(page)).toHaveText([`Given${said(day)}Tag numberNone`])
  expect(await filled(page)).toEqual(['Show rabies certificate'])
})

/** Of phones, from the narrowest to the widest. */
const WIDTHS = [320, 344, 360, 375, 390, 402, 412, 430, 440]

test('the rabies date stays on one line, however large the text', async ({ page, request }) => {
  const day = await today(request)
  const pet = await addPet(request)
  const { id: care_item_id } = await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
  for (const [index, due] of ['11-28', '09-30', '05-28'].map((end) => `${Number(day.slice(0, 4)) + 3}-${end}`).entries()) {
    await addEvent(request, { care_item_id, given_on: shift(day, index - 5), next_due_as_printed: due })
    await page.goto(`/proof/${pet.id}`)
    const date = rabies(page).locator('.rabies-main')
    await expect(date).toHaveText(said(due))
    for (const [width, text] of WIDTHS.flatMap((each) => [100, 130, 200].map((size) => [each, size]))) {
      await page.setViewportSize({ width, height: 844 })
      await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}%`), text)
      const [box, size] = await date.evaluate((element) => [
        element.getBoundingClientRect().height,
        parseFloat(getComputedStyle(element).fontSize),
      ])
      expect.soft(box, `${due} at ${width}px and ${text}%`).toBeLessThan(size * 1.5)
      expect(size, `${due} at ${width}px and ${text}%`).toBeGreaterThan(44)
    }
  }
})

test('the other vaccines are rows on the page itself, with their paperwork', async ({ page, request }) => {
  const pet = await addPet(request)
  const { id: care_item_id } = await vaccine(request, pet, 'Lyme', { given: -90, due: 200 })
  await vaccine(request, pet, 'DHPP', { given: -5, due: 300 })
  const file = await addDocument(request, pet.id, 'lyme.pdf')
  await addEvent(request, { care_item_id, given_on: await today(request), document_id: file.id })
  await page.goto(`/proof/${pet.id}`)
  for (const name of ['Lyme', 'DHPP']) {
    expect((await row(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(62)
  }
  await expect(page.getByRole('region', { name: 'Other vaccines' })).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await button(page, 'Paperwork for Lyme').click()
  await expect(page.getByRole('dialog', { name: 'lyme.pdf' })).toBeVisible()
})

test('a summary that did not load can be tried again, without a filled button', async ({ page, request }) => {
  const pet = await addPet(request)
  await page.route('**/vaccine-summary.pdf', (route) => route.abort())
  await page.goto(`/proof/${pet.id}`)
  const problem = page.locator('.card', { has: page.getByRole('alert') })
  await expect(problem).toContainText("Couldn't load the summary.")
  await expect(problem.getByRole('button', { name: 'Try again' })).toHaveClass(/secondary/)
  await expectAccessible(page)
})

test('a missing certificate can be added from here', async ({ page, request }) => {
  const pet = await addPet(request)
  await vaccine(request, pet, 'Rabies', { given: -5, due: 300 })
  await page.goto(`/proof/${pet.id}`)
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
    await addPet(request, { color: 'orange' })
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

test('it opens on the pet that was shown last', async ({ page, request }) => {
  await addPet(request)
  const enzo = await addPet(request, { name: 'Enzo' })
  await page.goto('/proof')
  await isFor(page, 'Takumi')
  await others(page).getByRole('link', { name: 'Switch to Enzo' }).click()
  await isFor(page, 'Enzo')
  await expect(rabies(page)).toBeVisible()
  await page.goto('/proof')
  await expect(page).toHaveURL(`/proof/${enzo.id}`)
})

test('the name of the other pet leads to it, and Back leaves proof', async ({ page, request }) => {
  await addPet(request)
  await addPet(request, { name: 'Enzo' })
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

test('with one pet there is nothing to choose', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/proof')
  await isFor(page, 'Takumi')
  await expect(others(page)).toHaveCount(0)
})

test("the header is in the pet's color, up to the edges", async ({ page, request }) => {
  await addPet(request)
  // With two pets or fewer, because a row of faces takes the place of the large one.
  const pet = await addPet(request, { name: 'Rex' })
  for (const [name, color] of [
    ['orange', 'rgb(255, 179, 107)'],
    ['tan', 'rgb(217, 181, 162)'],
    ['gold', 'rgb(235, 199, 101)'],
    ['blue', 'rgb(185, 203, 221)'],
    ['mauve', 'rgb(217, 188, 214)'],
    ['gray', 'rgb(195, 203, 201)'],
  ]) {
    const fields = { name: 'Rex', species: 'dog', sex: 'male', breed: 'Mixed', birth_date: null }
    await replace(request, `/pets/${pet.id}`, { ...fields, color: name, birth_date_is_estimate: false })
    await page.goto(`/proof/${pet.id}`)
    await isFor(page, 'Rex')
    await expect(header(page)).toHaveCSS('background-color', color)
    await expect(header(page)).toContainText('Mixed, male')
    const box = (await header(page).boundingBox())!
    expect(box).toMatchObject({ x: 0, y: 0, width: 390 })
    // The face stays inside it.
    const face = (await header(page).locator('.pet-face').boundingBox())!
    expect(face.y + face.height).toBeLessThanOrEqual(box.y + box.height)
    await expectAccessible(page)
  }
})

test("a pet whose proof is still loading never shows another pet's", async ({ page, request }) => {
  const pet = await addPet(request)
  const enzo = await addPet(request, { name: 'Enzo' })
  await vaccine(request, pet, 'Lyme', { given: -5, due: 200 })
  // Nothing is saved on the phone, so the answer is all there is.
  await page.route('**/vaccine-summary.pdf', (route) => route.abort())
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(`**/pets/${enzo.id}/vaccine-proof`, async (route) => {
    await held
    await route.continue()
  })
  await page.goto(`/proof/${pet.id}`)
  await expect(row(page, 'Lyme')).toBeVisible()
  await others(page).getByRole('link', { name: 'Switch to Enzo' }).click()
  await isFor(page, 'Enzo')
  await expect(page.getByText('Lyme')).toHaveCount(0)
  await expect(rabies(page)).toHaveCount(0)
  release()
  await expect(rabies(page)).toContainText("Rabies isn't tracked")
})

test('that it is saved is announced, in the element that was there before', async ({ page, request }) => {
  await addPet(request)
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
  const pet = await addPet(request)
  await page.route('**/vaccine-proof', (route) => route.abort())
  await page.goto(`/proof/${pet.id}`)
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
  const pet = await addPet(request)
  await page.goto(`/proof/${pet.id}`)
  // Once a new copy is saved, the summary is read again. A click in that moment would be lost.
  await page.waitForLoadState('networkidle')
  const download = page.waitForEvent('download')
  await button(page, 'Share vaccine summary').click()
  expect((await download).suggestedFilename()).toBe(`Takumi vaccine summary ${day}.pdf`)
})

test('a pet that is gone says so, and with no pets there is setup', async ({ page, request }) => {
  await addPet(request)
  await page.goto('/proof/999999')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That pet no longer exists')
  await reset(request)
  await page.goto('/proof')
  await expect(page).toHaveURL('/setup')
})

test('it is well built, with the longest names and with the usual ones', async ({ page, request }) => {
  const long = await seedLong(request)
  await page.goto(`/proof/${long.pet.id}`)
  await expect(button(page, 'Share vaccine summary')).toBeEnabled()
  await expectAccessible(page)
  await expectWellBuilt(page)

  await reset(request)
  const pet = await addPet(request)
  await addPet(request, { name: 'Enzo' })
  const item = await vaccine(request, pet, 'Rabies', { given: -5, due: 900 })
  const file = await addDocument(request, pet.id)
  const given_on = await today(request)
  const next_due_as_printed = shift(given_on, 900)
  await addEvent(request, { care_item_id: item.id, given_on, next_due_as_printed, tag_number: '00-000', document_id: file.id })
  await vaccine(request, pet, 'DHPP', { given: -5, due: 300 })
  const bordetella = await vaccine(request, pet, 'Bordetella', { given: -400, due: -6 })
  await addEvent(request, { care_item_id: bordetella.id, given_on: shift(given_on, -380), next_due_as_printed: shift(given_on, -6), document_id: file.id })
  await vaccine(request, pet, 'Leptospirosis', {})
  await page.goto(`/proof/${pet.id}`)
  await expect(button(page, 'Share vaccine summary')).toBeEnabled()
  await page.setViewportSize({ width: 390, height: 1000 })
  await page.screenshot({ path: test.info().outputPath('proof.png') })
  await expectAccessible(page)
  await expectWellBuilt(page)
})
