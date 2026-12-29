import type { Page } from '@playwright/test'

import { expect, reset, test } from './helpers.ts'
import { CLINIC, type Long, seedLong } from './longNames.ts'
import { expectWellBuilt } from './measure.ts'

// Every address, with the longest names there can be. What only shows sometimes is in
// sometimes.spec.ts, so that the two can run side by side.

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
/** The app says "vaccine", also where only a screen reader hears it. `shot` is only a stored value. */
async function expectNoShot(page: Page): Promise<void> {
  const found = await page.evaluate(() => {
    const said = [document.title]
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) said.push((walker.currentNode as Text).data)
    for (const element of document.body.querySelectorAll('*')) {
      for (const name of ['aria-label', 'aria-description', 'title', 'alt', 'placeholder']) {
        said.push(element.getAttribute(name) ?? '')
      }
    }
    return said.filter((text) => /\bshots?\b/i.test(text))
  })
  expect.soft(found, 'says "shot"').toEqual([])
}

/** It comes once the pet's files have loaded. */
const hasFiles = (page: Page) =>
  expect(page.getByRole('button', { name: 'Use a file already uploaded' })).toBeVisible()

/** The summary is there to share, and all of it is saved. */
async function hasProof(page: Page) {
  await expect(page.getByText(/^Saved offline/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Share vaccine summary' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Save a copy to Files' })).toBeEnabled()
}

async function openDetails(page: Page) {
  await hasFiles(page)
  await page.getByText('More details').click()
}

/** Opens what is folded, and what is folded inside that. */
async function openAll(page: Page) {
  await expect(page.getByRole('group', { name: 'What to show' })).toBeVisible()
  const closed = page.getByRole('button', { expanded: false })
  while ((await closed.count()) > 0) await closed.first().click()
}

/** The address of each screen, and what tells that all of it is there. */
const SCREENS: [name: string, path: (long: Long) => string, ready: (page: Page) => Promise<unknown>][] = [
  [
    'Today, with every kind of row',
    () => '/',
    async (page) => {
      await expect(page.getByText('Given today')).toBeVisible()
      await expect(page.getByRole('button', { name: /^Mark given/ })).toHaveCount(2)
      await expect(page.getByRole('link', { name: /^Log it for/ })).toHaveCount(4)
      await expect(page.getByRole('link', { name: /^Finished/ })).toHaveCount(2)
      await expect(page.getByRole('heading', { name: 'Needs a due date' })).toBeVisible()
    },
  ],
  ['Add, opened from the tab bar', () => '/add', hasFiles],
  ['a new vaccine', ({ rabies }) => `/add?item=${rabies.id}`, openDetails],
  ['a new dose', ({ drops }) => `/add?item=${drops.id}`, openDetails],
  ['a new visit', () => '/add?type=visit', hasFiles],
  ['a new weight', () => '/add?type=weight', (page) => expect(page.getByLabel('Weight in pounds')).toBeVisible()],
  ['a pet with records', ({ pet }) => `/pets/${pet.id}`, (page) => page.getByText('All weights').click()],
  [
    'Pets, opened from the tab bar',
    () => '/pets',
    async (page) => {
      await expect(page).toHaveURL(/\/pets\/\d+$/)
      // The cards come after the address, and all at once.
      await expect(page.getByRole('heading', { name: 'History' })).toBeVisible()
    },
  ],
  [
    'a pet without records',
    ({ empty }) => `/pets/${empty.id}`,
    (page) => expect(page.getByText('Nothing logged yet')).toBeVisible(),
  ],
  [
    'the full history, with everything open',
    ({ pet }) => `/pets/${pet.id}/history`,
    (page) => openAll(page),
  ],
  ...['vaccines', 'meds', 'visits'].map(
    (show): (typeof SCREENS)[number] => [
      `the history of ${show}, with everything open`,
      ({ pet }) => `/pets/${pet.id}/history?show=${show}`,
      (page) => openAll(page),
    ],
  ),
  [
    'the history of a pet without records',
    ({ empty }) => `/pets/${empty.id}/history`,
    (page) => expect(page.getByText('Nothing logged yet')).toBeVisible(),
  ],
  [
    'a vaccine that was given',
    ({ event }) => `/events/${event.id}`,
    async (page) => {
      await expect(page.getByLabel('Lot number')).toBeVisible()
      await hasFiles(page)
    },
  ],
  ['a visit', ({ visit }) => `/visits/${visit.id}`, (page) => expect(page.getByLabel('Clinic')).toHaveValue(CLINIC)],
  ['a weight', ({ weight }) => `/weights/${weight.id}`, (page) => expect(page.getByLabel('Date')).toBeVisible()],
  [
    'Settings',
    () => '/settings',
    async (page) => {
      await expect(page.getByRole('button', { name: 'Track again' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Restore' })).toBeVisible()
      for (const card of await page.locator('.fold-pet').all()) await card.click()
    },
  ],
  [
    "an archived pet's settings",
    ({ archived }) => `/settings/pets/${archived.id}`,
    (page) => expect(page.getByRole('button', { name: /^Delete / })).toBeVisible(),
  ],
  [
    "a pet's settings",
    ({ pet }) => `/settings/pets/${pet.id}`,
    (page) => expect(page.getByLabel('Breed (optional)')).toBeVisible(),
  ],
  [
    'the settings of a vaccine with no record',
    ({ overdue }) => `/settings/items/${overdue.id}`,
    (page) => expect(page.getByLabel('Next due')).toBeVisible(),
  ],
  [
    'the settings of a med that was given',
    ({ drops }) => `/settings/items/${drops.id}`,
    (page) => expect(page.getByRole('link', { name: 'latest record' })).toBeVisible(),
  ],
  [
    'setup, with vaccines and meds',
    ({ pet }) => `/setup?pet=${pet.id}`,
    (page) => expect(page.getByRole('list', { name: 'Added so far' })).toBeVisible(),
  ],
  [
    'proof, opened from the tab bar',
    () => '/proof',
    hasProof,
  ],
  [
    'proof for a pet without records',
    ({ empty }) => `/proof/${empty.id}`,
    async (page) => {
      await expect(page.getByText("Rabies isn't tracked")).toBeVisible()
      await hasProof(page)
    },
  ],
  [
    'a file',
    ({ file }) => `/documents/${file.id}`,
    async (page) => {
      await expect(page.getByRole('img')).toHaveCount(10)
      await expect(page.getByRole('button', { name: 'Share original' })).toBeEnabled()
    },
  ],
  [
    'logging vaccines from a file',
    ({ file }) => `/documents/${file.id}/log`,
    (page) => expect(page.getByRole('img')).toHaveCount(10),
  ],
  ['a file that is gone', () => '/documents/9999', (page) => expect(heading(page)).toHaveText(/no longer exists/)],
  [
    'logging from a file that is gone',
    () => '/documents/9999/log',
    (page) => expect(heading(page)).toHaveText(/no longer exists/),
  ],
  ['proof for a pet that is gone', () => '/proof/9999', (page) => expect(heading(page)).toHaveText(/no longer exists/)],
  ['a record that is gone', () => '/events/9999', (page) => expect(heading(page)).toHaveText(/no longer exists/)],
  ['a pet that is gone', () => '/pets/9999', (page) => expect(heading(page)).toHaveText(/no longer exists/)],
  [
    'settings that are gone',
    () => '/settings/items/9999',
    (page) => expect(page.getByRole('alert')).toBeVisible(),
  ],
  ['an unknown address', () => '/labs', (page) => expect(heading(page)).toHaveText('Page not found')],
]

test('setup is well built', async ({ page, request }) => {
  await reset(request)
  await page.goto('/')
  await expect(page).toHaveURL('/setup')
  await expect(heading(page)).toHaveText('Add a pet')

  await expectNoShot(page)
  await expectWellBuilt(page)
})

test.describe('with the longest names', () => {
  // Nothing here changes a record, so they are added once.
  let long: Long
  test.beforeAll(async ({ request }) => {
    long = await seedLong(request)
  })

  for (const [name, path, ready] of SCREENS) {
    test(`${name} is well built`, async ({ page }) => {
      await page.goto(path(long))
      await ready(page)

      await expectNoShot(page)
      await expectWellBuilt(page)
    })
  }
})
