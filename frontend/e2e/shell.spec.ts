import type { Page } from '@playwright/test'

import { addPet, addEvent, addItem, expect, expectAccessible, reset, shift, test, today } from './helpers.ts'

const LIGHT = 'rgb(244, 246, 244)'
const DARK = 'rgb(0, 0, 0)'

// With no pets, every screen leads to setup.
test.beforeEach(async ({ request }) => {
  await reset(request)
  await addPet(request)
})

const tabs = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link')

test('the tab bar opens each screen and marks the current one', async ({ page }) => {
  await page.goto('/')
  await expect(tabs(page)).toHaveCount(4)
  const [first, second, third, fourth] = await tabs(page).all()
  await expect(first).toHaveAccessibleName('Today')
  await expect(second).toHaveAccessibleName('Pets')
  await expect(third).toHaveAccessibleName('Proof')
  await expect(fourth).toHaveAccessibleName('Add a record')

  await fourth.click()
  await expect(page).toHaveURL('/add')
  // A form has a way out of its own instead.
  await expect(tabs(page)).toHaveCount(0)
  await page.getByRole('link', { name: 'Close' }).click()

  const screens = [
    [second, /\/pets\/\d+$/],
    [third, /\/proof\/\d+$/],
    [first, '/'],
  ] as const
  for (const [tab, path] of screens) {
    await tab.click()
    await expect(page).toHaveURL(path)
    await expect(tab).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('[aria-current]')).toHaveCount(1)
  }
  await expect(page.getByText(/labs/i)).toHaveCount(0)
})

test('a new screen sets the title and takes focus to its heading', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('Today · Pet health')
  await expect(page.locator('body')).toBeFocused()

  await tabs(page).nth(1).click()

  await expect(page).toHaveTitle('Takumi · Pet health')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('going back to the page the app was opened on focuses its heading', async ({ page }) => {
  await page.goto('/')
  await tabs(page).nth(1).click()
  await expect(page).toHaveTitle('Takumi · Pet health')

  await page.goBack()

  await expect(page).toHaveTitle('Today · Pet health')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('a reload leaves focus where the browser puts it', async ({ page }) => {
  await page.goto('/')
  await tabs(page).nth(1).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await page.reload()

  await expect(page).toHaveTitle('Takumi · Pet health')
  await expect(page.locator('body')).toBeFocused()
})

test('uses Figtree, served by the app', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('body')).toHaveCSS('font-family', /^"?Figtree/)

  const loaded = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family)
  })

  expect(loaded.join()).toContain('Figtree')
})

test('follows the system theme until one is chosen', async ({ page }) => {
  const body = page.locator('body')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(body).toHaveCSS('background-color', LIGHT)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(body).toHaveCSS('background-color', DARK)

  await page.evaluate(() => localStorage.setItem('theme', 'light'))
  await page.reload()
  await expect(body).toHaveCSS('background-color', LIGHT)

  await page.evaluate(() => localStorage.setItem('theme', 'dark'))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await expect(body).toHaveCSS('background-color', DARK)
})

test('a saved theme is there before the app has started', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  await page.route('**/assets/*.js', (route) => route.abort())

  await page.goto('/')

  await expect(page.locator('#root')).toBeEmpty()
  await expect(page.locator('body')).toHaveCSS('background-color', DARK)
})

test('an expired session offers to sign in again', async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 401, json: { detail: 'No' } }))
  await page.goto('/')

  const notice = page.getByRole('region', { name: 'Your session has expired' })
  await expect(notice).toBeVisible()
  await expect(notice).toBeFocused()
  await expectAccessible(page)

  const signIn = page.waitForRequest('**/api/sign-in')
  await notice.getByRole('button', { name: 'Sign in again' }).click()
  expect((await signIn).isNavigationRequest()).toBe(true)
})

test('says when the server is out of reach, and tries again', async ({ page, context }) => {
  await page.goto('/pets')
  await context.setOffline(true)
  await tabs(page).first().click()

  const problem = page.getByRole('alert')
  await expect(problem).toHaveText("Can't reach the server. Check your connection.")
  await expectAccessible(page)

  const retry = page.getByRole('button', { name: 'Try again' })
  await retry.click()
  await expect(problem).toHaveText("Can't reach the server. Check your connection.")
  await expect(retry).toBeFocused()

  await context.setOffline(false)
  await retry.click()
  await expect(problem).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
})

test('the empty shell is accessible', async ({ page }) => {
  for (const path of ['/', '/add', '/pets']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expectAccessible(page)
  }
})

test('the helpers add and clear records', async ({ request }) => {
  await reset(request)
  const day = await today(request)
  expect(shift('2027-02-28', 1)).toBe('2027-03-01')
  expect(shift('2027-01-01', -1)).toBe('2026-12-31')

  const pet = await addPet(request)
  const item = await addItem(request, { pet_id: pet.id, name: 'Rabies', is_rabies: true })
  await addEvent(request, {
    care_item_id: item.id,
    given_on: day,
    next_due_as_printed: shift(day, 365),
  })
  const items = await request.get('/api/care-items')
  expect(await items.json()).toMatchObject([{ next_due: shift(day, 365), status: 'current' }])

  await reset(request)
  expect(await (await request.get('/api/pets')).json()).toEqual([])
})
