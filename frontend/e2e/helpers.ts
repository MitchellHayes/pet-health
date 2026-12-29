import AxeBuilder from '@axe-core/playwright'
import { type APIRequestContext, test as base, expect, type Page } from '@playwright/test'

import { origin } from '../playwright.config.ts'
import type { CareEvent, CareItem, Dog, Today, Visit, Weight } from '../src/types.ts'

export { expect, origin }

/** Playwright's `test`, which also fails if the page asks any other host for anything. */
export const test = base.extend<{ onlyLocalRequests: void }>({
  onlyLocalRequests: [
    async ({ context }, use) => {
      const outside: string[] = []
      await context.route(
        (url) => url.protocol.startsWith('http') && url.hostname !== 'localhost',
        async (route) => {
          outside.push(route.request().url())
          await route.abort()
        },
      )
      await use()
      expect(outside, 'requests to other hosts').toEqual([])
    },
    { auto: true },
  ],
})

async function call<T>(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<T> {
  // The server refuses changes that don't come from its own pages.
  const response = await request.fetch(`/api${path}`, { method, data, headers: { Origin: origin } })
  if (!response.ok()) {
    throw new Error(`${method} ${path} answered ${response.status()}: ${await response.text()}`)
  }
  return (response.status() === 204 ? undefined : await response.json()) as T
}

/** Deletes every record. What others depend on goes last, or the API refuses. */
export async function reset(request: APIRequestContext): Promise<void> {
  for (const path of ['/care-events', '/care-items', '/visits', '/weights', '/dogs']) {
    for (const { id } of await call<{ id: number }[]>(request, 'GET', path)) {
      await call(request, 'DELETE', `${path}/${id}`)
    }
  }
}

export function addDog(
  request: APIRequestContext,
  fields: Partial<Omit<Dog, 'id' | 'photo_document_id'>> = {},
): Promise<Dog> {
  const defaults = { name: 'Takumi', sex: 'male', breed: 'Mixed' }
  return call(request, 'POST', '/dogs', { ...defaults, ...fields })
}

type ItemFields = Omit<CareItem, 'id' | 'next_due' | 'status' | 'latest_events'>

/** A shot with no due date, unless `fields` says otherwise. */
export function addItem(
  request: APIRequestContext,
  fields: Pick<ItemFields, 'dog_id' | 'name'> & Partial<ItemFields & { last_given_on: string }>,
): Promise<CareItem> {
  return call(request, 'POST', '/care-items', { kind: 'shot', ...fields })
}

type EventFields = Omit<CareEvent, 'id' | 'document_id' | 'document' | 'created_by' | 'created_at'>

export function addEvent(
  request: APIRequestContext,
  fields: Pick<EventFields, 'care_item_id' | 'given_on'> & Partial<EventFields>,
): Promise<CareEvent> {
  return call(request, 'POST', '/care-events', fields)
}

export function addVisit(
  request: APIRequestContext,
  fields: Pick<Visit, 'dog_id' | 'visited_on'> & Partial<Omit<Visit, 'id' | 'document_id' | 'document'>>,
): Promise<Visit> {
  return call(request, 'POST', '/visits', fields)
}

export function addWeight(request: APIRequestContext, fields: Omit<Weight, 'id'>): Promise<Weight> {
  return call(request, 'POST', '/weights', fields)
}

/** Replaces a whole record, as the other person's phone might. */
export function replace(request: APIRequestContext, path: string, data: unknown): Promise<unknown> {
  return call(request, 'PUT', path, data)
}

/** Deletes a record, as the other person's phone might. */
export function remove(request: APIRequestContext, path: string): Promise<void> {
  return call(request, 'DELETE', path)
}

/** Every record of one sort, such as `/dogs`. */
export function list<T>(request: APIRequestContext, path: string): Promise<T[]> {
  return call(request, 'GET', path)
}

/** The server's date, which may not be this machine's. */
export async function today(request: APIRequestContext): Promise<string> {
  return (await call<Today>(request, 'GET', '/today')).today
}

/** The date `days` after `day`, or before it if negative. Both are written YYYY-MM-DD. */
export function shift(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

/** Checks the page as it stands against WCAG 2.2 AA in light, then dark. */
export async function expectAccessible(page: Page): Promise<void> {
  const html = page.locator('html')
  const chosen = await html.getAttribute('data-theme')
  for (const theme of ['light', 'dark']) {
    // Set here and not through the system theme, which a saved choice would override.
    await html.evaluate((element, value) => element.setAttribute('data-theme', value), theme)
    await expect(html).toHaveCSS('color-scheme', theme)
    const { violations } = await new AxeBuilder({ page })
      .withTags(WCAG_22_AA)
      // Axe leaves this WCAG 2.2 rule off unless asked.
      .options({ rules: { 'target-size': { enabled: true } } })
      .analyze()
    const problems = violations.flatMap(({ id, nodes }) =>
      nodes.map(({ target, failureSummary }) => `${id} at ${target.join(' ')}: ${failureSummary}`),
    )
    expect(problems, `accessibility problems in ${theme}`).toEqual([])
  }
  await html.evaluate((element, value) => {
    if (value === null) element.removeAttribute('data-theme')
    else element.setAttribute('data-theme', value)
  }, chosen)
}
