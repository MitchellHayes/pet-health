// @vitest-environment node
import { beforeEach, expect, test, vi } from 'vitest'

import type { DocumentInfo, Proof } from './types'

type Store = typeof import('./proofStore')

/** The SHA-256 of what the files hold. */
const SUMS: Record<string, string> = {}
for (const text of ['old', 'new', 'enzo']) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  SUMS[text] = [...new Uint8Array(bytes)].map((each) => each.toString(16).padStart(2, '0')).join('')
}

/** Cache Storage in memory. `step` runs before each operation, and may throw as a phone would. */
class FakeCaches {
  all = new Map<string, Map<string, { body: Uint8Array<ArrayBuffer>; type: string }>>()
  step: (operation: string) => void = () => {}

  async open(name: string) {
    this.step('open')
    if (!this.all.has(name)) this.all.set(name, new Map())
    const files = this.all.get(name)!
    const read = (path: string) => {
      const file = files.get(path)
      return file && new Response(file.body, { headers: { 'Content-Type': file.type } })
    }
    return {
      put: async (path: string, response: Response) => {
        this.step(`put ${path}`)
        const type = response.headers.get('Content-Type') ?? ''
        files.set(path, { body: new Uint8Array(await response.arrayBuffer()), type })
      },
      match: async (path: string) => {
        this.step(`read ${path}`)
        return read(path)
      },
      keys: async () => [...files.keys()].map((path) => ({ url: `http://pets${path}` })),
      read,
    }
  }
  async match(path: string, { cacheName }: { cacheName: string }) {
    if (!this.all.has(cacheName)) return undefined
    return (await this.open(cacheName)).read(path)
  }
  async has(name: string) {
    return this.all.has(name)
  }
  async delete(name: string) {
    this.step('delete')
    return this.all.delete(name)
  }
  async keys() {
    return [...this.all.keys()]
  }
  copies = () => [...this.all.keys()].filter((name) => name.startsWith('proof-copy-'))
}

let phone: FakeCaches
let server: Record<string, unknown>
/** What was asked for, without `/api`. */
let asked: string[]
let store: Store

const file = (id: number, content: string): DocumentInfo => ({
  id,
  pet_id: 1,
  original_name: `${id}.pdf`,
  mime_type: 'application/pdf',
  size: content.length,
  sha256: SUMS[content],
  pages: 2,
  images: 2,
  kept: false,
  uses: 1,
  created_at: '2026-12-01T00:00:00Z',
})

/** Puts a pet on the server, whose rabies certificate is `document`. */
function serve(id: number, name: string, document: DocumentInfo, content: string) {
  const proof: Proof = {
    pet: {
      id,
      name,
      species: 'dog',
      color: 'gray',
      sex: 'male',
      breed: 'Mixed',
      birth_date: null,
      birth_date_is_estimate: false,
    },
    tz: 'America/New_York',
    today: '2026-12-28',
    vaccines: [
      {
        item_id: id,
        name: 'Rabies',
        is_rabies: true,
        next_due: '2027-12-01',
        status: 'current',
        events: [
          { id, given_on: '2026-12-01', next_due_as_printed: null, tag_number: 'T', document },
        ],
      },
    ],
  }
  Object.assign(server, {
    [`/pets/${id}/vaccine-proof`]: proof,
    [`/pets/${id}/vaccine-summary.pdf`]: `summary of ${name} with ${document.id}`,
    [`/documents/${document.id}/file`]: content,
    [`/documents/${document.id}/pages/1`]: `${content}, page 1`,
    [`/documents/${document.id}/pages/2`]: `${content}, page 2`,
  })
}

/** Starts the app again, on the same phone. */
async function restart() {
  vi.resetModules()
  store = await import('./proofStore')
}

beforeEach(async () => {
  phone = new FakeCaches()
  asked = []
  server = { '/pets': [{ id: 1, name: 'Takumi' }, { id: 2, name: 'Enzo' }] }
  serve(1, 'Takumi', file(10, 'old'), 'old')
  serve(2, 'Enzo', file(20, 'enzo'), 'enzo')
  vi.stubGlobal('caches', phone)
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('fetch', async (address: string) => {
    const path = address.replace('/api', '')
    if (path !== '/me') asked.push(path)
    const found = server[path]
    if (found instanceof Error) throw found
    if (found === undefined) return Response.json({ detail: 'Gone' }, { status: 404 })
    return typeof found === 'string' ? new Response(found) : Response.json(found)
  })
  await restart()
})

/** What the phone would show with no connection, after a restart. */
async function offline() {
  const { copy, problem } = await look()
  const text = async (path: string) => (await store.savedFile(path))?.text()
  const certificate = copy?.proofs[1].vaccines[0].events[0].document?.id
  return {
    pets: copy?.pets.map((each) => each.name),
    certificate,
    summary: await text('/pets/1/vaccine-summary.pdf'),
    original: await text(`/documents/${certificate}/file`),
    pages: [
      await text(`/documents/${certificate}/pages/1`),
      await text(`/documents/${certificate}/pages/2`),
    ],
    problem,
  }
}

async function look() {
  await restart()
  const before = globalThis.fetch
  vi.stubGlobal('fetch', async () => {
    throw new TypeError('offline')
  })
  await store.sync()
  vi.stubGlobal('fetch', before)
  return store.savedProof()
}

const OLD = {
  pets: ['Takumi', 'Enzo'],
  certificate: 10,
  summary: 'summary of Takumi with 10',
  original: 'old',
  pages: ['old, page 1', 'old, page 2'],
}
const NEW = {
  pets: ['Takumi', 'Enzo'],
  certificate: 11,
  summary: 'summary of Takumi with 11',
  original: 'new',
  pages: ['new, page 1', 'new, page 2'],
}

test('everything for every pet opens without a connection', async () => {
  await store.sync()
  expect(store.savedProof()).toMatchObject({ saving: false, problem: null })
  expect(await offline()).toMatchObject(OLD)
  expect(await (await store.savedFile('/documents/20/pages/2'))?.text()).toBe('enzo, page 2')
})

test('a save cut off at any step leaves one whole copy, and says when it is the old one', async () => {
  // Counts the steps of a whole save first.
  await store.sync()
  serve(1, 'Takumi', file(11, 'new'), 'new')
  const start = structuredClone(phone.all)
  let steps = 0
  phone.step = () => void steps++
  await store.sync()
  phone.step = () => {}
  expect(await offline()).toMatchObject(NEW)
  expect(steps).toBeGreaterThan(30)

  let olds = 0
  for (let last = 0; last < steps; last++) {
    phone.all = structuredClone(start)
    await restart()
    let step = 0
    // Everything fails from here on, as when the app is closed.
    phone.step = () => {
      if (step++ >= last) throw new Error('cut off')
    }
    await store.sync()
    const { problem } = store.savedProof()
    phone.step = () => {}

    const found = await offline()
    expect([OLD.certificate, NEW.certificate]).toContain(found.certificate)
    expect(found, `after ${last} steps`).toMatchObject(found.certificate === 10 ? OLD : NEW)
    if (found.certificate === 10) {
      olds++
      expect(problem, `after ${last} steps`).not.toBeNull()
    }
  }
  expect(olds).toBeGreaterThan(20)

  // What was left behind goes with the next good save.
  await restart()
  await store.sync()
  expect(phone.copies()).toHaveLength(1)
})

test('an answer that is lost at any request leaves the old copy', async () => {
  await store.sync()
  serve(1, 'Takumi', file(11, 'new'), 'new')
  asked = []
  await store.sync()
  const requests = [...new Set(asked)]
  expect(requests.length).toBeGreaterThan(6)
  serve(1, 'Takumi', file(10, 'old'), 'old')
  await store.sync()

  serve(1, 'Takumi', file(11, 'new'), 'new')
  for (const path of requests) {
    const good = server[path]
    server[path] = new TypeError('lost')
    await store.sync()
    server[path] = good
    expect(store.savedProof().problem, path).not.toBeNull()
    expect(await offline(), path).toMatchObject(OLD)
  }
})

test('a file that never changes is not downloaded again', async () => {
  await store.sync()
  asked = []
  await store.sync()
  expect(asked.filter((path) => path.startsWith('/documents'))).toEqual([])
  expect(await offline()).toMatchObject(OLD)
})

test('a replaced certificate is gone from the phone', async () => {
  await store.sync()
  serve(1, 'Takumi', file(11, 'new'), 'new')
  await store.sync()
  expect(await store.savedFile('/documents/10/file')).toBeNull()
  expect(phone.copies()).toHaveLength(1)
  expect(await offline()).toMatchObject(NEW)
})

test('a pet goes only once the server says it is gone', async () => {
  await store.sync()
  const pets = server['/pets'] as object[]
  server['/pets'] = new TypeError('offline')
  await store.sync()
  expect(Object.keys(store.savedProof().copy!.proofs)).toEqual(['1', '2'])
  server['/pets'] = pets.slice(0, 1)
  await store.sync()
  expect(Object.keys(store.savedProof().copy!.proofs)).toEqual(['1'])
})

test.each([
  ['an original that arrives damaged', () => (server['/documents/10/file'] = 'odd')],
  [
    'a page that is written damaged',
    () => {
      phone.step = (step) => {
        if (step !== 'read /api/documents/10/pages/2') return
        for (const files of phone.all.values()) {
          const page = files.get('/api/documents/10/pages/2')
          if (page) page.body = new Uint8Array([1])
        }
      }
    },
  ],
  [
    'a full phone',
    () => {
      phone.step = (step) => {
        if (step.startsWith('put')) throw new DOMException('Full', 'QuotaExceededError')
      }
    },
  ],
  [
    'blocked storage',
    () => {
      phone.step = () => {
        throw new DOMException('Blocked', 'SecurityError')
      }
    },
  ],
  ['no storage at all', () => vi.stubGlobal('caches', undefined)],
])('%s is never called saved', async (_, spoil) => {
  spoil()
  await store.sync()
  const { copy, problem } = store.savedProof()
  expect(copy).toBeNull()
  expect(store.reasonFor(problem!)).toMatch(/\w+\.$/)
})

test('a damaged page in the old copy is downloaded again', async () => {
  await store.sync()
  for (const files of phone.all.values()) {
    const page = files.get('/api/documents/10/pages/1')
    if (page) page.body = new Uint8Array([1])
  }
  expect(await store.savedFile('/documents/10/pages/1')).toBeNull()
  await store.sync()
  expect(await offline()).toMatchObject(OLD)
})

test('what the phone has cleared is no longer called saved', async () => {
  await store.sync()
  for (const files of phone.all.values()) files.delete('/api/documents/10/pages/1')
  expect((await look()).copy).toBeNull()
})

test('a change during a save is saved after it', async () => {
  const first = store.sync()
  while (!asked.includes('/documents/20/file')) await new Promise((resolve) => setTimeout(resolve))
  serve(1, 'Takumi', file(11, 'new'), 'new')
  await Promise.all([first, store.sync()])
  expect(await offline()).toMatchObject(NEW)
})

/** Turns the saved copy into what the app saved when there were only dogs. */
function makeOlder() {
  const [name] = phone.copies()
  const parse = (body: Uint8Array) => JSON.parse(new TextDecoder().decode(body))
  const write = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
  const dogOf = ({ species: _, color: _color, ...dog }: Record<string, unknown>) => dog
  const current = phone.all.get('proof-current')!
  const entry = current.get('/current')!
  const { pets, files, ...list } = parse(entry.body)
  const old = (path: string) => path.replace('/pets/', '/dogs/')
  current.set('/current', {
    ...entry,
    body: write({
      ...list,
      dogs: pets.map(dogOf),
      files: Object.fromEntries(Object.entries(files).map(([path, sum]) => [old(path), sum])),
    }),
  })
  const copy = phone.all.get(name)!
  for (const [path, file] of [...copy]) {
    copy.delete(path)
    let { body } = file
    if (path.endsWith('/vaccine-proof')) {
      const { pet, ...proof } = parse(body)
      for (const { events } of proof.vaccines) {
        for (const event of events) {
          const { pet_id, ...document } = event.document
          event.document = { ...document, dog_id: pet_id }
        }
      }
      body = write({ ...proof, dog: dogOf(pet) })
    }
    copy.set(old(path), { ...file, body })
  }
}

test('a copy from when there were only dogs is read, and stays until a new one is whole', async () => {
  await store.sync()
  const before = store.savedProof().copy!
  makeOlder()
  await restart()
  // Neither the server nor the phone lets it save a new one.
  server['/pets'] = new TypeError('offline')
  await store.sync()

  const { copy, problem } = store.savedProof()
  expect(problem).not.toBeNull()
  expect(copy!.savedAt).toBe(before.savedAt)
  expect(copy!.pets).toEqual([
    { id: 1, name: 'Takumi', species: 'dog', color: 'orange' },
    { id: 2, name: 'Enzo', species: 'dog', color: 'tan' },
  ])
  expect(copy!.proofs[1].pet).toMatchObject({ name: 'Takumi', species: 'dog', color: 'orange' })
  expect(copy!.proofs[1].vaccines).toEqual(before.proofs[1].vaccines)
  expect(await (await store.savedFile('/documents/10/file'))!.text()).toBe('old')

  // Back online, it is replaced as any other copy, without asking again for what never changes.
  server['/pets'] = [{ id: 1, name: 'Takumi', species: 'dog', color: 'blue' }]
  asked = []
  await store.sync()
  expect(store.savedProof().copy!.pets).toEqual(server['/pets'])
  expect(asked.filter((path) => path.startsWith('/documents'))).toEqual([])
  expect(phone.copies()).toHaveLength(1)
})
