import type { APIRequestContext, Locator, Page } from '@playwright/test'

import { longDay, shortDay } from '../src/dates.ts'
import {
  addDocument,
  addDog,
  addEvent,
  addItem,
  addVisit,
  archive,
  expect,
  expectAccessible,
  list,
  reset,
  shift,
  test,
  today,
} from './helpers.ts'

test.beforeEach(({ request }) => reset(request))

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const section = (page: Page | Locator, name: string) => page.getByRole('region', { name, exact: true })
const show = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const recordLinks = (page: Page | Locator) => page.locator('main a[href^="/events/"], main a[href^="/visits/"]')
const addresses = (links: Locator) =>
  links.evaluateAll((all) => all.map((each) => each.getAttribute('href')!))

const monthly = { kind: 'med', repeat_every: 1, repeat_unit: 'month' } as const

/** The last ten whole years: 120 doses, 40 vaccines and 15 visits. */
async function seedTenYears(request: APIRequestContext) {
  const day = await today(request)
  const last = Number(day.slice(0, 4)) - 1
  const years = Array.from({ length: 10 }, (_, index) => last - index)
  const dog = await addDog(request)
  const chew = await addItem(request, { ...monthly, dog_id: dog.id, name: 'Chew' })
  const names = ['Rabies', 'DHPP', 'Lepto', 'Bordetella']
  const vaccines = []
  for (const name of names) {
    vaccines.push(await addItem(request, { dog_id: dog.id, name, is_rabies: name === 'Rabies' }))
  }
  for (const [index, year] of years.entries()) {
    for (let month = 1; month <= 12; month++) {
      const given_on = `${year}-${String(month).padStart(2, '0')}-01`
      await addEvent(request, { care_item_id: chew.id, given_on })
    }
    for (const { id } of vaccines) {
      await addEvent(request, { care_item_id: id, given_on: `${year}-10-14`, clinic: 'Elm Street' })
    }
    await addVisit(request, { dog_id: dog.id, visited_on: `${year}-10-14`, reason: 'Annual exam' })
    if (index % 2 === 0) await addVisit(request, { dog_id: dog.id, visited_on: `${year}-03-02` })
  }
  return { dog, chew, last, years }
}

test('ten years open quickly, with every record there exactly once', async ({ page, request }) => {
  test.setTimeout(90_000)
  const { dog, last, years } = await seedTenYears(request)
  const records = [
    ...(await list<{ id: number }>(request, '/care-events')).map(({ id }) => `/events/${id}`),
    ...(await list<{ id: number }>(request, '/visits')).map(({ id }) => `/visits/${id}`),
  ].sort()
  expect(records).toHaveLength(175)

  // The profile stays short, and doses that repeat don't push the rest out.
  await page.goto(`/dogs/${dog.id}`)
  const recent = section(page, 'History')
  await expect(recent.getByRole('heading', { level: 3 })).toHaveCount(3)
  await expect(recent).not.toContainText('Chew')
  await recent.getByRole('link', { name: 'See all 175 records' }).click()

  await expect(page).toHaveURL(`/dogs/${dog.id}/history`)
  await expect(heading(page)).toHaveText("Takumi's history")
  await expect(heading(page)).toBeFocused()
  await expect(page.getByText(`175 records since ${last - 9}`)).toBeVisible()

  // One row a year, and only the newest is open.
  const rows = page.locator('.fold-year')
  await expect(rows).toHaveCount(10)
  await expect(rows.first()).toHaveText(`${last} 2 visits, 4 vaccines, 12 doses`)
  await expect(rows.nth(1)).toHaveText(`${last - 1} 1 visit, 4 vaccines, 12 doses`)
  await expect(page.getByRole('button', { expanded: true })).toHaveCount(1)

  const closed = page.getByRole('button', { expanded: false })
  while ((await closed.count()) > 0) await closed.first().click()
  expect((await addresses(recordLinks(page))).sort()).toEqual(records)
  const numbers = (await rows.allTextContents()).flatMap((text) => text.match(/\d+(?= [a-z])/g)!.map(Number))
  expect(numbers.reduce((sum, each) => sum + each)).toBe(175)

  // The other ways to look at it have all of them too, between them.
  const found: string[] = []
  for (const name of ['Vaccines', 'Meds', 'Visits']) {
    await show(page, name).click()
    await expect(show(page, name)).toHaveAttribute('aria-pressed', 'true')
    while ((await closed.count()) > 0) await closed.first().click()
    found.push(...(await addresses(recordLinks(page))))
  }
  expect(found.sort()).toEqual(records)

  await page.goto(`/dogs/${dog.id}/history?show=meds`)
  await expect(section(page, 'Chew')).toContainText('Every month, 120 doses, last one')
  await expect(section(page, 'Chew').getByRole('listitem')).toHaveCount(years.length)
  await expect(page.locator('.given-then')).toHaveCount(120)

  // Loading and drawing it, with the server's part.
  const started = Date.now()
  await page.goto(`/dogs/${dog.id}/history`)
  await expect(rows).toHaveCount(10)
  expect(Date.now() - started).toBeLessThan(3_000)
})

test('a year of doses is one row, which opens to each of them', async ({ page, request }) => {
  const dog = await addDog(request)
  const chew = await addItem(request, { ...monthly, dog_id: dog.id, name: 'Chew' })
  const drops = await addItem(request, { dog_id: dog.id, kind: 'med', name: 'Ear drops' })
  const year = Number((await today(request)).slice(0, 4)) - 1
  // Two in one month are both counted, and fill one part.
  for (const day of ['01-01', '01-31', '03-01', '12-01']) {
    await addEvent(request, { care_item_id: chew.id, given_on: `${year}-${day}` })
  }
  await addEvent(request, { care_item_id: drops.id, given_on: `${year}-02-02` })
  await page.goto(`/dogs/${dog.id}/history`)

  const doses = page.getByRole('button', { name: '4 doses Chew Last one Dec 1' })
  await expect(doses).toHaveAttribute('aria-expanded', 'false')
  await doses.click()
  const given = page.locator('.history-doses').getByRole('listitem')
  await expect(given).toHaveText([/^Chew, Dec 1 /, /^Chew, Mar 1 /, /^Chew, Jan 31 /, /^Chew, Jan 1 /])
  await doses.click()
  await expect(given).toHaveCount(0)

  await show(page, 'Meds').click()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Chew', 'Ear drops'])
  const parts = section(page, 'Chew').locator('.months > span')
  await expect(parts).toHaveCount(12)
  const filled = await parts.evaluateAll((all) => all.map((each) => each.classList.contains('given-then')))
  expect(filled.flatMap((is, index) => (is ? [index + 1] : []))).toEqual([1, 3, 12])
  await section(page, 'Chew').getByRole('button', { name: `${year} 4 doses` }).click()
  await expect(section(page, 'Chew').locator('.given').getByRole('listitem')).toHaveCount(4)
  await expect(section(page, 'Ear drops').getByRole('listitem')).toHaveText(
    new RegExp(`^Ear drops, ${longDay(`${year}-02-02`)} `),
  )
})

test('vaccines say where they stand, also those that are no longer tracked', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const add = (name: string, fields = {}) => addItem(request, { dog_id: dog.id, name, ...fields })
  const [lyme, dhpp, bordetella, rabies] = [
    await add('Lyme', { active: false }),
    await add('DHPP'),
    await add('Bordetella'),
    await add('Rabies', { is_rabies: true }),
  ]
  await add('Never given')
  const give = (item: { id: number }, days: number, due: number | null) =>
    addEvent(request, {
      care_item_id: item.id,
      given_on: shift(day, days),
      next_due_as_printed: due === null ? null : shift(day, due),
    })
  await give(lyme, -20, null)
  await give(bordetella, -371, -6)
  await give(rabies, -10, null)
  for (const days of [-1, -300, -600, -900, -1200]) await give(dhpp, days, days === -1 ? 364 : null)
  await page.goto(`/dogs/${dog.id}/history?show=vaccines`)

  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Rabies', 'Bordetella', 'DHPP', 'Lyme'])
  await expect(section(page, 'Rabies')).toContainText('Date needed')
  await expect(section(page, 'Bordetella')).toContainText(`Expired ${longDay(shift(day, -6))}`)
  await expect(section(page, 'DHPP')).toContainText(`Until ${longDay(shift(day, 364))}`)
  await expect(section(page, 'Lyme')).toContainText('Not tracked')

  const rows = section(page, 'DHPP').getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText(longDay(shift(day, -1)))
  await page.getByRole('button', { name: 'Show 2 more of DHPP' }).click()
  await expect(rows).toHaveCount(5)
  await page.getByRole('button', { name: 'Show fewer of DHPP' }).click()
  await expect(rows).toHaveCount(3)
  await expectAccessible(page)
})

test('coming back from a record finds the same place', async ({ page, request }) => {
  const { dog, last } = await seedTenYears(request)
  const address = `/dogs/${dog.id}/history`
  await page.goto(`/dogs/${dog.id}`)
  await page.getByRole('link', { name: /^See all/ }).click()

  const early = page.getByRole('button', { name: new RegExp(`^${last - 8} `) })
  await early.click()
  const inYear = section(page, String(last - 8))
  await inYear.getByRole('button', { name: /^12 doses/ }).click()
  const dose = inYear.getByRole('link', { name: /^Chew, Apr 1 / })

  // With Back, with the button on the form, after saving, and after deleting the one above it.
  for (const leave of [
    () => page.goBack(),
    () => page.getByRole('link', { name: 'Back to the history' }).click(),
    () => page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]) {
    await dose.click()
    await expect(heading(page)).toHaveText('Edit Chew for Takumi')
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible()
    await leave()
    await expect(page).toHaveURL(address)
    await expect(early).toHaveAttribute('aria-expanded', 'true')
    await expect(dose).toBeInViewport()
  }
  await dose.click()
  await page.getByRole('button', { name: 'Delete record' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL(address)
  await expect(page.getByRole('status')).toHaveText('Deleted Chew for Takumi')
  await expect(inYear.getByRole('button', { name: /^11 doses/ })).toBeVisible()
  await expect(page.getByText(/^174 records since/)).toBeVisible()

  // What is picked is in the address, and changing it is no step of its own.
  await show(page, 'Visits').click()
  await expect(page).toHaveURL(`${address}?show=visits`)
  await page.getByRole('link', { name: /^Annual exam/ }).last().click()
  await expect(heading(page)).toHaveText('Edit visit for Takumi')
  await page.goBack()
  await expect(show(page, 'Visits')).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(show(page, 'Visits')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: 'Back to Takumi' }).click()
  await expect(page).toHaveURL(`/dogs/${dog.id}`)
})

test('a file opened from the history leads back to it', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const item = await addItem(request, { dog_id: dog.id, name: 'Rabies' })
  const file = await addDocument(request, dog.id)
  await addEvent(request, { care_item_id: item.id, given_on: day, document_id: file.id })
  await page.goto(`/dogs/${dog.id}/history?show=vaccines`)
  await page.getByRole('link', { name: `Paperwork for Rabies, ${longDay(day)}` }).click()
  await expect(page).toHaveURL(`/documents/${file.id}`)
  await page.getByRole('link', { name: 'Back to the history' }).click()
  await expect(page).toHaveURL(`/dogs/${dog.id}/history?show=vaccines`)
})

test("a med's name on the profile leads to its doses", async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  for (const name of ['Ant drops', 'Bee drops', 'Chew', 'Heartworm']) {
    const item = await addItem(request, { ...monthly, dog_id: dog.id, name })
    for (let each = 0; each < 5; each++) {
      await addEvent(request, { care_item_id: item.id, given_on: shift(day, -370 * each) })
    }
  }
  await addItem(request, { ...monthly, dog_id: dog.id, name: 'Not given yet' })
  await page.goto(`/dogs/${dog.id}`)
  // With nothing but doses that repeat there is no day to show, but it isn't empty.
  await expect(section(page, 'History')).not.toContainText('Nothing logged yet')
  await expect(section(page, 'Meds').getByRole('link', { name: /^Not given yet/ })).toHaveCount(0)
  await section(page, 'Meds').getByRole('link', { name: /^Heartworm .*, see its doses$/ }).click()
  await expect(show(page, 'Meds')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('heading', { name: 'Heartworm' })).toBeInViewport()
})

test('with nothing logged there is nothing to pick from', async ({ page, request }) => {
  const dog = await addDog(request)
  await addItem(request, { dog_id: dog.id, name: 'Rabies' })
  await page.goto(`/dogs/${dog.id}/history`)
  await expect(page.getByText('Nothing logged yet')).toBeVisible()
  await expect(page.getByRole('group', { name: 'What to show' })).toHaveCount(0)

  await addVisit(request, { dog_id: dog.id, visited_on: await today(request) })
  await page.reload()
  await expect(page.getByText(/^1 record since/)).toBeVisible()
  await show(page, 'Vaccines').click()
  await expect(page.getByText('No vaccines logged yet')).toBeVisible()
  await show(page, 'Meds').click()
  await expect(page.getByText('No meds logged yet')).toBeVisible()
})

test('+ on the history logs for that dog, and a dog that is gone says so', async ({ page, request }) => {
  await addDog(request)
  const enzo = await addDog(request, { name: 'Enzo' })
  await page.goto(`/dogs/${enzo.id}/history`)
  await expect(heading(page)).toHaveText("Enzo's history")
  await page.getByRole('link', { name: 'Add a record' }).click()
  await expect(show(page, 'Enzo')).toHaveAttribute('aria-pressed', 'true')

  await archive(request, enzo)
  for (const path of [`/dogs/${enzo.id}`, `/dogs/${enzo.id}/history`, '/dogs/9999/history']) {
    await page.goto(path)
    await expect(heading(page)).toHaveText('That dog no longer exists')
  }
})

test('the history is accessible with everything open', async ({ page, request }) => {
  const day = await today(request)
  const dog = await addDog(request)
  const chew = await addItem(request, { ...monthly, dog_id: dog.id, name: 'Chew' })
  const rabies = await addItem(request, { dog_id: dog.id, name: 'Rabies' })
  for (const days of [-800, -801, -802, -803]) {
    await addEvent(request, { care_item_id: chew.id, given_on: shift(day, days) })
    await addEvent(request, { care_item_id: rabies.id, given_on: shift(day, days), clinic: 'Elm Street' })
  }
  await addVisit(request, { dog_id: dog.id, visited_on: day, reason: 'Checkup' })
  for (const each of ['all', 'vaccines', 'meds', 'visits']) {
    await page.goto(`/dogs/${dog.id}/history?show=${each}`)
    await expect(page.getByRole('group', { name: 'What to show' })).toBeVisible()
    const closed = page.getByRole('button', { expanded: false })
    while ((await closed.count()) > 0) await closed.first().click()
    await expectAccessible(page)
  }
  await page.goto(`/dogs/${dog.id}/history`)
  await expect(page.locator('.history-day h3')).toHaveText(shortDay(day))
})
