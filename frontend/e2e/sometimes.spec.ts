import type { Page } from '@playwright/test'

import { nearDay } from '../src/dates.ts'
import type { Today } from '../src/types.ts'
import {
  addDocument,
  addPet,
  addEvent,
  addItem,
  expect,
  list,
  pdf,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'
import { FILE, long, seedLong, wordy } from './longNames.ts'
import { expectWellBuilt } from './measure.ts'

// What only shows sometimes, with the longest names there can be. Each address on its own is in
// everywhere.spec.ts, so that the two can run side by side.

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true })
const message = (page: Page) => page.getByRole('status')

/** Whatever a message covers, it can be sent away. */
async function dismiss(page: Page) {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  // A long one is cut short, so the rest has to be in reach without a finger or a mouse.
  await message(page).focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => message(page).evaluate((element) => element.scrollTop)).toBeGreaterThan(0)

  await button(page, 'Dismiss').click()
  await expect(message(page)).toBeEmpty()
}

test('nothing due in 30 days, with what comes next', async ({ page, request }) => {
  await reset(request)
  const pet = await addPet(request, { name: long('Takumi') })
  const initial_next_due = shift(await today(request), 60)
  await addItem(request, { pet_id: pet.id, name: long('Rabies'), initial_next_due })

  await page.goto('/')
  await expect(page.getByText(/^Nothing due until /)).toBeVisible()

  await expectWellBuilt(page)
})

test('what was marked given, with Undo', async ({ page, request }) => {
  await reset(request)
  const next_due = shift(await today(request), 4)
  for (const name of [long('Takumi'), long('Enzo'), long('Momo')]) {
    const pet = await addPet(request, { name })
    // The last pet gets nothing, so that the message says the names of the others.
    if (name === long('Momo')) continue
    await addItem(request, {
      pet_id: pet.id,
      kind: 'med',
      name: long('Heartworm'),
      initial_next_due: next_due,
      repeat_every: 1,
      repeat_unit: 'month',
    })
  }
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Nothing due until /)
  await button(page, `Mark given ${long('Heartworm')} for ${long('Takumi')} and ${long('Enzo')}`).click()
  await expect(button(page, 'Undo')).toBeVisible()

  await expectWellBuilt(page)
  await dismiss(page)
})

test('what was marked given for only one pet', async ({ page, request }) => {
  await seedLong(request)
  const { upcoming } = (await (await request.get('/api/today')).json()) as Today
  const { items } = upcoming.find((entry) => entry.name === long('Heartworm'))!
  await page.route('**/api/care-events', (route) =>
    route.request().postDataJSON()?.care_item_id === items[1].id ? route.abort() : route.continue(),
  )
  await page.goto('/')
  await page.getByRole('button', { name: `Mark given ${long('Heartworm')}` }).click()
  await expect(message(page)).toContainText(/^Saved for .* but not for/)

  await expectWellBuilt(page)
  await dismiss(page)
})

test('an expired session, over a form', async ({ page, request }) => {
  const { pet } = await seedLong(request)
  await page.goto(`/settings/pets/${pet.id}`)
  await field(page, 'Breed (optional)').fill('Shiba')
  await page.route('**/api/**', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await button(page, 'Save').click()
  await expect(page.getByRole('region', { name: 'Your session has expired' })).toBeVisible()

  await expectWellBuilt(page)
})

test('no connection', async ({ page, request }) => {
  await seedLong(request)
  await page.route('**/api/**', (route) => route.abort())
  await page.goto('/')
  await expect(button(page, 'Try again')).toBeVisible()

  await expectWellBuilt(page)
})

test('a screen whose first request is never answered still loads', async ({ page, request }) => {
  await reset(request)
  await addPet(request)
  for (const path of ['pets', 'today']) {
    let isLost = false
    await page.route(`**/api/${path}`, (route) => {
      if (isLost) return route.continue()
      // As when a connection dies without a word: neither an answer nor an error.
      isLost = true
    })
    await page.goto('/')
    await expect(page.getByRole('link', { name: /^Takumi, / }), path).toBeVisible({ timeout: 15_000 })
    expect(isLost, path).toBe(true)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  }
})

test('the question before deleting a record', async ({ page, request }) => {
  const { event } = await seedLong(request)
  await page.goto(`/events/${event.id}`)
  await button(page, 'Delete record').click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await expectWellBuilt(page)
})

test('the questions before archiving and deleting a pet', async ({ page, request }) => {
  const { pet, archived } = await seedLong(request)
  await page.goto(`/settings/pets/${pet.id}`)
  await page.getByRole('button', { name: /^Archive / }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expectWellBuilt(page)

  await page.goto(`/settings/pets/${archived.id}`)
  await page.getByRole('button', { name: /^Delete / }).click()
  await page.getByRole('dialog').getByRole('textbox').fill(archived.name)
  await expect(button(page, 'Delete for good')).toBeEnabled()
  await expectWellBuilt(page)
})

test('the question before deleting an item with records', async ({ page, request }) => {
  const { day, second, old } = await seedLong(request)
  const file = await addDocument(request, second.id, FILE)
  await addEvent(request, { care_item_id: old.id, given_on: day, document_id: file.id })
  await page.goto(`/settings/items/${old.id}`)
  await button(page, 'Delete').click()
  await expect(button(page, 'Delete, but keep the paperwork')).toBeVisible()
  await expectWellBuilt(page)
})

test('the question before leaving setup', async ({ page, request }) => {
  const { empty } = await seedLong(request)
  await page.goto(`/setup?pet=${empty.id}`)
  await field(page, 'Name').fill(long('Rabies'))
  await button(page, 'Done').click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await expectWellBuilt(page)
})

test('the question before saving a dose with no next date', async ({ page, request }) => {
  const { drops } = await seedLong(request)
  await page.goto(`/add?item=${drops.id}`)
  await expect(page.getByText(/^Suggested/)).toBeVisible()
  await field(page, 'Next due').fill('')
  await button(page, 'Save dose').click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await expectWellBuilt(page)
})

test('errors in a shot and in the new vaccine inside it', async ({ page, request }) => {
  await seedLong(request)
  await page.goto('/add?type=shot&item=new')
  await button(page, 'Add vaccine').click()
  await expect(field(page, 'Name')).toHaveAttribute('aria-invalid', 'true')
  await field(page, 'Given').fill('')
  await button(page, 'Save vaccine').click()
  await expect(field(page, 'Given')).toHaveAttribute('aria-invalid', 'true')

  await expectWellBuilt(page)
})

test('a new medicine that is there already', async ({ page, request }) => {
  await seedLong(request)
  await page.goto('/add?type=med&item=new')
  await field(page, 'Name').fill(long('Drops'))
  await button(page, 'Add med').click()
  await expect(page.getByRole('alert')).toContainText('is already in the list')

  await expectWellBuilt(page)
})

test('a record that could not be saved', async ({ page, request }) => {
  const { event } = await seedLong(request)
  await page.goto(`/events/${event.id}`)
  await field(page, 'Product').fill('Other')
  await page.route(`**/api/care-events/${event.id}`, (route) => route.abort())
  await button(page, 'Save').click()
  await expect(page.locator('[data-problem]')).toBeVisible()

  await expectWellBuilt(page)
})

test('Settings, with both forms open and wrong', async ({ page, request }) => {
  const { pet } = await seedLong(request)
  await page.goto('/settings')
  await page.locator('.fold-pet').first().click()
  await button(page, `Add a vaccine or med for ${pet.name}`).click()
  await page.getByRole('radio', { name: 'Med', exact: true }).check()
  await field(page, 'Repeats every').fill('1.5')
  await button(page, 'Add med').click()
  await expect(field(page, 'Repeats every')).toHaveAttribute('aria-invalid', 'true')
  await button(page, 'Add a pet').click()
  await button(page, 'Add pet').click()
  await expect(field(page, 'Sex')).toHaveAttribute('aria-invalid', 'true')

  await expectWellBuilt(page)
})

test('focus in what stays at the bottom does not move the page', async ({ page, request }) => {
  await seedLong(request)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Next 30 days' })).toBeVisible()
  for (const withMessage of [false, true]) {
    if (withMessage) {
      await page.getByRole('button', { name: `Mark given ${long('Heartworm')}` }).click()
      await expect(button(page, 'Undo')).toBeVisible()
    }
    for (const size of ['100%', '200%']) {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), size)
      // From the last control before it, but with the page scrolled elsewhere, as by a finger.
      await page.evaluate(() => {
        const last = [...document.querySelectorAll<HTMLElement>('main a, main button')].at(-1)!
        last.focus({ preventScroll: true })
        window.scrollTo(0, 300)
      })
      for (let press = 0; press < (withMessage ? 6 : 3); press++) {
        await page.keyboard.press('Tab')
        const { inDock, scrolled } = await page.evaluate(() => ({
          inDock: document.activeElement!.closest('.dock') !== null,
          scrolled: window.scrollY,
        }))
        expect({ withMessage, size, press, inDock, scrolled }).toEqual({
          withMessage, size, press, inDock: true, scrolled: 300,
        })
      }
    }
  }
})

test('on a phone 360 wide, a repeat and its unit have a row each in a card', async ({ page, request }) => {
  const { pet } = await seedLong(request)
  await page.goto('/settings')
  await page.locator('.fold-pet').first().click()
  await button(page, `Add a vaccine or med for ${pet.name}`).click()
  await page.getByRole('radio', { name: 'Med', exact: true }).check()
  for (const width of [360, 375]) {
    await page.setViewportSize({ width, height: 700 })
    const [every, unit] = await Promise.all(
      ['Repeats every', 'Unit'].map((label) => field(page, label).boundingBox()),
    )
    expect(unit!.y, `at ${width}px`).toBeGreaterThanOrEqual(every!.y + every!.height)
    expect(unit!.x + unit!.width, `at ${width}px`).toBeCloseTo(every!.x + every!.width, 0)
  }
})

test('a name is never squeezed until a word breaks', async ({ page, request }) => {
  await reset(request)
  const day = await today(request)
  const { id: pet_id } = await addPet(request)
  const add = (name: string, days?: number, fields = {}) =>
    addItem(request, { pet_id, name, initial_next_due: days ? shift(day, days) : null, ...fields })
  const med = { kind: 'med', repeat_every: 1, repeat_unit: 'month' }
  await add('Leptospirosis 4-way', 217)
  await add('Leptospirosis', 217)
  await add('Lyme', 217)
  await add('Leptospirosis late', -400)
  await add('Leptospirosis soon', 14)
  await add('Leptospirosis undated')
  await add('Leptospirosis stopped', 14, { active: false })
  await add('Methylprednisolone', -3, med)
  await add('Methylprednisolone acetate', 4, med)
  await add('Methylprednisolone tablets', undefined, med)
  await add('Methylprednisolone stopped', 4, { ...med, active: false })

  for (const path of [`/pets/${pet_id}`, '/', '/settings', `/setup?pet=${pet_id}`]) {
    await page.goto(path)
    await expect(page.locator('main li strong', { hasText: 'Leptospirosis' }).first()).toBeVisible()
    for (const width of [320, 390]) {
      for (const size of [100, 200]) {
        await page.setViewportSize({ width, height: 844 })
        await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}%`), size)
        expect.soft(await page.evaluate(brokenWords), `${path} at ${width}px, ${size}%`).toEqual([])
      }
    }
    await page.evaluate(() => document.documentElement.style.removeProperty('font-size'))
  }

  // The status goes under a name when it doesn't fit beside it, and starts where the name does.
  await page.goto(`/pets/${pet_id}`)
  const status = `No record, due ${nearDay(shift(day, 217), day)}`
  for (const [name, width, isUnder] of [
    ['Leptospirosis 4-way', 320, true],
    ['Leptospirosis 4-way', 390, true],
    ['Lyme', 390, false],
  ] as const) {
    await page.setViewportSize({ width, height: 844 })
    const row = page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) })
    const [nameBox, statusBox] = await Promise.all(
      [name, status].map((text) => row.getByText(text, { exact: true }).boundingBox()),
    )
    expect(statusBox!.y >= nameBox!.y + nameBox!.height, `${name} at ${width}px`).toBe(isUnder)
    if (isUnder) expect(statusBox!.x).toBe(nameBox!.x)
  }
})

/**
 * Runs in the page. The words of names in lists that are broken, though a line would hold them.
 * A hyphen is a fair place to break.
 */
function brokenWords(): string[] {
  const broken: string[] = []
  for (const name of document.querySelectorAll<HTMLElement>('main li strong')) {
    const text = [...name.childNodes].find((node) => node instanceof Text)
    if (!text || name.closest('.entry-day')) continue
    const row = name.closest('li')!
    const { paddingLeft, paddingRight } = getComputedStyle(row)
    const line = row.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
    for (const { index, 0: word } of text.data.matchAll(/[^\s-]+/g)) {
      const range = document.createRange()
      range.setStart(text, index)
      range.setEnd(text, index + word.length)
      const isBroken = new Set([...range.getClientRects()].map((part) => part.top)).size > 1
      if (!isBroken) continue
      const whole = name.cloneNode() as HTMLElement
      whole.textContent = word
      whole.style.cssText = 'position: absolute; white-space: nowrap'
      name.after(whole)
      const fits = whole.getBoundingClientRect().width <= line
      whole.remove()
      if (fits) broken.push(`${word} in "${text.data}"`)
    }
  }
  return broken
}

test('the message after saving a record', async ({ page, request }) => {
  const { second } = await seedLong(request)
  await page.goto(`/add?type=weight&pet=${second.id}`)
  await field(page, 'Weight in pounds').fill('18.6')
  await button(page, 'Save weight').click()
  await expect(message(page)).toHaveText(`Weight saved for ${wordy('Enzo')}`)
  await expect(page.getByText('All weights')).toBeVisible()
  expect(await list(request, `/weights?pet_id=${second.id}`)).toHaveLength(1)

  await expectWellBuilt(page)
  await dismiss(page)
})

const pick = (page: Page) =>
  page.locator('input[type=file]').setInputFiles({ name: FILE, mimeType: 'application/pdf', buffer: pdf() })

test('two certificates and a missing one', async ({ page, request }) => {
  const { day, pet, rabies: item } = await seedLong(request)
  const care_item_id = item.id
  for (const name of [FILE, `second-${FILE}`.slice(-255)]) {
    const file = await addDocument(request, pet.id, name)
    await addEvent(request, { care_item_id, given_on: day, document_id: file.id })
  }
  await page.goto(`/proof/${pet.id}`)
  await expect(page.getByRole('button', { name: /^Show rabies certificate for/ })).toHaveCount(2)
  await expect(page.getByText(/^No certificate attached for tag/)).toBeVisible()
  // Once a new copy is saved the files are read again, and for that moment there is nothing to share.
  await expect(page.getByText(/^Saved offline/)).toBeVisible()
  await expect(button(page, 'Save a copy to Files')).toBeEnabled()
  await expectWellBuilt(page)

  await page.getByRole('button', { name: /^Show rabies certificate for/ }).first().click()
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Share original' })).toBeEnabled()
  await expectWellBuilt(page)
})

test('proof that could not be saved, without its summary', async ({ page, request }) => {
  const { pet } = await seedLong(request)
  await page.route('**/vaccine-summary.pdf', (route) => route.abort())
  await page.goto(`/proof/${pet.id}`)
  await expect(page.getByText(/^Not saved offline\./)).toBeVisible()
  await expect(page.getByRole('alert')).toContainText("Couldn't load the summary.")
  await expectWellBuilt(page)
})

test('proof that never loaded', async ({ page, request }) => {
  const { pet } = await seedLong(request)
  await page.route('**/api/**', (route) => route.abort())
  await page.goto(`/proof/${pet.id}`)
  await expect(button(page, 'Try again')).toBeVisible()
  await expectWellBuilt(page)
})

test('a file on its way, one that failed, and the ones to choose from', async ({ page, request }) => {
  const { rabies } = await seedLong(request)
  await page.goto(`/add?item=${rabies.id}`)
  await button(page, 'Use a file already uploaded').click()
  await expect(page.getByRole('button', { name: FILE })).toBeVisible()
  await expectWellBuilt(page)

  let lose = () => {}
  const held = new Promise<void>((resolve) => (lose = resolve))
  await page.route('**/api/documents?pet_id=*&name=*', async (route) => {
    await held
    await route.abort()
  })
  await pick(page)
  await expect(page.getByRole('progressbar')).toBeVisible()
  await expectWellBuilt(page)
  lose()
  await expect(button(page, 'Choose another file')).toBeVisible()
  await expectWellBuilt(page)
})

test('an attached file, with the way to log more from it', async ({ page, request }) => {
  const { rabies } = await seedLong(request)
  await page.goto(`/add?item=${rabies.id}`)
  await pick(page)
  await expect(page.getByRole('link', { name: 'Log more vaccines from this page' })).toBeVisible()
  await expectWellBuilt(page)
})

test('the question about paperwork before deleting', async ({ page, request }) => {
  const { visit } = await seedLong(request)
  await page.goto(`/visits/${visit.id}`)
  await button(page, 'Delete record').click()
  await expect(button(page, 'Keep the paperwork')).toBeVisible()
  await expectWellBuilt(page)
})

test('several vaccines from a file, with errors and a new one', async ({ page, request }) => {
  const { file, rabies } = await seedLong(request)
  await page.goto(`/documents/${file.id}/log`)
  await field(page, 'Vaccine').selectOption(String(rabies.id))
  await expect(page.getByText(/^Already logged/)).toBeVisible()
  await field(page, 'Given').fill('')
  await button(page, 'Add another').click()
  await field(page, 'Vaccine').nth(1).selectOption('Add new…')
  await button(page, 'Save 2 records').click()
  await expect(page.getByText('Enter a date')).toHaveCount(2)
  await expectWellBuilt(page)
})
