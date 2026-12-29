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
const card = (page: Page, dog = 'Takumi') => page.getByRole('region', { name: dog })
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

const STATES: [name: string, state: State, mark: string, rabies: (due: string) => string, row: (due: string) => string][] = [
  ['current', { given: -5, due: 200 }, 'current', (due) => `Rabies is current until ${due}`, (due) => `Until ${due}`],
  ['due soon', { given: -5, due: 9 }, 'due_soon', (due) => `Rabies is current until ${due}`, (due) => `Until ${due}`],
  ['due today', { given: -5, due: 0 }, 'due_soon', () => 'Rabies is due today', () => 'Due today'],
  ['past due', { given: -90, due: -1 }, 'overdue', (due) => `Rabies expired on ${due}`, (due) => `Expired ${due}`],
  ['given, with no date', { given: -5 }, 'date_needed', () => 'Rabies has no due date', () => 'Date needed'],
  ['never given', { due: 60 }, 'not_given', (due) => `No rabies vaccine yet Due ${due}`, () => 'No record'],
  ['never given, past due', { due: -4 }, 'not_given', (due) => `No rabies vaccine yet Was due ${due}`, () => 'No record'],
  ['never given, with no date', {}, 'not_given', () => 'No rabies vaccine yet', () => 'No record'],
]

for (const [name, state, mark, rabies, other] of STATES) {
  test(`${name}, in words and with a mark`, async ({ page, request }) => {
    const dog = await addDog(request)
    await vaccine(request, dog, 'Rabies', state)
    await vaccine(request, dog, 'Lyme', state)
    const due = said(shift(await today(request), state.due ?? 0))
    await page.goto(`/proof/${dog.id}`)

    await expect(card(page).locator('.rabies p').first()).toHaveText(rabies(due))
    await expect(card(page).locator(`.status-mark.${mark}`)).toBeVisible()
    await expect(row(page, 'Lyme').locator('.status-words')).toHaveText(other(due))
    await expect(row(page, 'Lyme').locator(`.status-mark.${mark}`)).toBeVisible()
    await expectAccessible(page, ['light'])
  })
}

test('with nothing tracked it says so', async ({ page, request }) => {
  const dog = await addDog(request)
  await page.goto(`/proof/${dog.id}`)
  await expect(card(page)).toContainText("Rabies isn't tracked")
  await expect(page.getByText('None are tracked')).toBeVisible()
  await expectAccessible(page, ['light'])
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
  await expect(card(page)).toContainText(said(shift(day, 700)))
  for (const tag of ['T-1', 'T-2', 'T-3']) {
    await expect(card(page).getByText(`Given ${said(day)}. Tag: ${tag}`)).toBeVisible()
  }
  await expect(page.getByText('No certificate attached for tag T-3')).toBeVisible()
  await button(page, 'Show rabies certificate for tag T-2').click()
  const viewer = page.getByRole('dialog', { name: 'second.pdf' })
  await expect(viewer.getByRole('img')).toHaveCount(2)
  await expect(viewer.getByRole('button', { name: 'Share original' })).toBeEnabled()
  await expectAccessible(page, ['light'])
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

test('the screen is light when the phone and the app are dark', async ({ page, request }) => {
  await addDog(request)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  await page.goto('/')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
  await page.getByRole('link', { name: 'Proof' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Vaccine proof')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(244, 246, 244)')
  await expect(page.locator('.tabs')).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await page.getByRole('link', { name: 'Today' }).click()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)')
})

test('it opens on the dog that was shown last', async ({ page, request }) => {
  await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  await page.goto('/proof')
  await expect(card(page)).toBeVisible()
  await page.getByRole('navigation', { name: 'Choose a dog' }).getByRole('link', { name: 'Enzo' }).click()
  await expect(card(page, 'Enzo')).toBeVisible()
  await page.goto('/proof')
  await expect(page).toHaveURL(`/proof/${enzo.id}`)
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
  await expectAccessible(page, ['light'])
  await expectWellBuilt(page)

  await reset(request)
  const dog = await addDog(request)
  await addDog(request, { name: 'Enzo' })
  const rabies = await vaccine(request, dog, 'Rabies', { given: -5, due: 900 })
  const file = await addDocument(request, dog.id)
  const given_on = await today(request)
  const next_due_as_printed = shift(given_on, 900)
  await addEvent(request, { care_item_id: rabies.id, given_on, next_due_as_printed, tag_number: '00-000', document_id: file.id })
  await vaccine(request, dog, 'DHPP', { given: -5, due: 300 })
  const bordetella = await vaccine(request, dog, 'Bordetella', { given: -400, due: -6 })
  await addEvent(request, { care_item_id: bordetella.id, given_on: shift(given_on, -380), next_due_as_printed: shift(given_on, -6), document_id: file.id })
  await vaccine(request, dog, 'Leptospirosis', {})
  await page.goto(`/proof/${dog.id}`)
  await expect(button(page, 'Share vaccine summary')).toBeEnabled()
  await page.setViewportSize({ width: 390, height: 1000 })
  await page.screenshot({ path: test.info().outputPath('proof.png') })
  await expectAccessible(page, ['light'])
  await expectWellBuilt(page)
})
