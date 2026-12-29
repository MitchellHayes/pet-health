import AxeBuilder from '@axe-core/playwright'
import { type APIRequestContext, test as base, expect, type Page } from '@playwright/test'

import { origin } from '../playwright.config.ts'
import { VERSION } from '../src/version.ts'
import type { CareEvent, CareItem, DocumentInfo, Pet, Today, Visit, Weight } from '../src/types.ts'

export { expect, origin }

/** Playwright's `test`, which also fails if the page asks any other host for anything. */
export const test = base.extend<{ onlyLocalRequests: void }>({
  // Not in the config, which would add it to what the app itself asks for too.
  request: async ({ playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: VERSION })
    await use(request)
    await request.dispose()
  },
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

/** Deletes every pet, and with it everything there is. Only an archived pet can be deleted. */
export async function reset(request: APIRequestContext): Promise<void> {
  for (const pet of await call<Pet[]>(request, 'GET', '/pets')) await archive(request, pet)
  for (const { id } of await call<Pet[]>(request, 'GET', '/pets?archived=true')) {
    await call(request, 'DELETE', `/pets/${id}`)
  }
}

export function archive(request: APIRequestContext, { id }: Pet): Promise<Pet> {
  return call(request, 'PUT', `/pets/${id}/archived`, { archived: true })
}

export function addPet(
  request: APIRequestContext,
  fields: Partial<Omit<Pet, 'id' | 'photo_document_id' | 'archived'>> = {},
): Promise<Pet> {
  const defaults = { name: 'Takumi', sex: 'male', breed: 'Mixed' }
  return call(request, 'POST', '/pets', { ...defaults, ...fields })
}

type ItemFields = Omit<CareItem, 'id' | 'next_due' | 'status' | 'latest_events'>

/** A shot with no due date, unless `fields` says otherwise. */
export function addItem(
  request: APIRequestContext,
  fields: Pick<ItemFields, 'pet_id' | 'name'> & Partial<ItemFields & { last_given_on: string }>,
): Promise<CareItem> {
  return call(request, 'POST', '/care-items', { kind: 'shot', ...fields })
}

type EventFields = Omit<CareEvent, 'id' | 'document_id' | 'document' | 'created_by' | 'created_at'>

export function addEvent(
  request: APIRequestContext,
  fields: Pick<EventFields, 'care_item_id' | 'given_on'> & Partial<EventFields & { document_id: number }>,
): Promise<CareEvent> {
  return call(request, 'POST', '/care-events', fields)
}

export function addVisit(
  request: APIRequestContext,
  fields: Pick<Visit, 'pet_id' | 'visited_on'> & Partial<Omit<Visit, 'id' | 'document'>>,
): Promise<Visit> {
  return call(request, 'POST', '/visits', fields)
}

/** A PDF whose pages each show a line of text. */
export function pdf(pages = 1, text = 'Rabies certificate'): Buffer {
  const kids = Array.from({ length: pages }, (_, index) => `${4 + 2 * index} 0 R`)
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    `<</Type /Pages /Kids [${kids.join(' ')}] /Count ${pages}>>`,
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
    ...kids.flatMap((_, index) => {
      const content = `BT /F 28 Tf 60 700 Td (${text}, page ${index + 1}) Tj ET`
      return [
        `<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + 2 * index} 0 R` +
          ' /Resources <</Font <</F 3 0 R>>>>>>',
        `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
      ]
    }),
  ]
  let file = '%PDF-1.7\n'
  const offsets = objects.map((each, index) => {
    const offset = file.length
    file += `${index + 1} 0 obj\n${each}\nendobj\n`
    return offset
  })
  const start = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  file += offsets.map((each) => `${String(each).padStart(10, '0')} 00000 n \n`).join('')
  file += `trailer\n<</Size ${objects.length + 1} /Root 1 0 R>>\nstartxref\n${start}\n%%EOF\n`
  return Buffer.from(file)
}

/** Uploads a file, as the form does when one is picked. */
export async function addDocument(
  request: APIRequestContext,
  pet_id: number,
  name = 'rabies.pdf',
  content = pdf(),
): Promise<DocumentInfo> {
  const response = await request.post('/api/documents', {
    params: { pet_id, name },
    data: content,
    headers: { Origin: origin, 'Content-Type': 'application/pdf' },
  })
  if (!response.ok()) throw new Error(`Upload answered ${response.status()}: ${await response.text()}`)
  return (await response.json()) as DocumentInfo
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

/** Every record of one sort, such as `/pets`. */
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
  // As tall as the page, so that the bar at the bottom lies over nothing. Axe passes a control that
  // is behind it without looking, and measures one at its edge by the part that shows. Whether
  // everything can be scrolled clear of the bar on a real screen is for `expectWellBuilt`.
  const view = page.viewportSize()!
  for (let height = view.height, tries = 0; tries < 5; tries++) {
    const needed = await html.evaluate((element) => element.scrollHeight)
    if (needed <= height) break
    height = needed
    await page.setViewportSize({ width: view.width, height })
  }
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
  await page.setViewportSize(view)
}
