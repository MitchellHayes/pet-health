import { apiBlob, apiFetch, savedChange } from './api'
import { newerList, newerProof, olderPath } from './olderProof'
import { originalPath, pagePath, summaryPath } from './paths'
import { makeStore } from './store'
import type { DocumentInfo, Pet, Proof } from './types'

/**
 * Keeps each pet's vaccine proof on the phone, with the summary and the paperwork behind it, for
 * where there is no signal.
 *
 * A copy is written whole, into a cache of its own. Everything in it is read back and compared,
 * and only then does one last write make it the current copy. Whatever goes wrong before that
 * leaves the older copy as it was.
 */

/** The start of the name of every copy's cache. */
const COPY = 'proof-copy-'
/** The cache that says which copy is current, and the only thing in it. */
const CURRENT = 'proof-current'
const ENTRY = '/current'

type Manifest = {
  cache: string
  savedAt: string
  pets: Pet[]
  /** The SHA-256 of every file in the copy, by its path. */
  files: Record<string, string>
}

export type SavedCopy = { savedAt: string; pets: Pet[]; proofs: Record<string, Proof> }

type State = {
  /** The current copy. Undefined until storage has been read, and null if there is none. */
  copy: SavedCopy | null | undefined
  saving: boolean
  /** Why the last try failed. */
  problem: Error | null
}

const state = makeStore<State>({ copy: undefined, saving: false, problem: null })

export const useSavedProof = state.use
/** The same, outside a component. */
export const savedProof = state.get

const proofPath = (petId: number) => `/pets/${petId}/vaccine-proof`

/** Each file in a pet's proof, once. */
export function filesOf(proof: Proof): DocumentInfo[] {
  const all = proof.vaccines.flatMap((each) => each.events).flatMap((each) => each.document ?? [])
  return all.filter((file, at) => all.findIndex((each) => each.id === file.id) === at)
}

async function digest(blob: Blob): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const damaged = () => new Error("A file wasn't saved whole.")

/** The current copy's list, if everything on it is there. The phone may have cleared some. */
async function readManifest(): Promise<Manifest | null> {
  const answer = await caches.match(ENTRY, { cacheName: CURRENT })
  if (!answer) return null
  const manifest = newerList<Manifest>(await answer.json())
  // Not `open`, which would make an empty one.
  if (!(await caches.has(manifest.cache))) return null
  const cache = await caches.open(manifest.cache)
  const there = new Set((await cache.keys()).map(({ url }) => new URL(url).pathname))
  return Object.keys(manifest.files).every((path) => there.has(`/api${path}`)) ? manifest : null
}

/** Where a file is in the copy, or null if it isn't in it. */
function placeOf({ files }: Manifest, path: string): string | null {
  return [path, olderPath(path)].find((each) => Object.hasOwn(files, each)) ?? null
}

async function readFile(manifest: Manifest, path: string): Promise<Blob | null> {
  const place = placeOf(manifest, path)
  if (!place) return null
  const answer = await caches.match(`/api${place}`, { cacheName: manifest.cache })
  return answer ? answer.blob() : null
}

async function readCopy(): Promise<SavedCopy | null> {
  const manifest = await readManifest()
  if (!manifest) return null
  const proofs: SavedCopy['proofs'] = {}
  for (const { id } of manifest.pets) {
    const file = await readFile(manifest, proofPath(id))
    if (!file) return null
    proofs[id] = newerProof(JSON.parse(await file.text()))
  }
  return { savedAt: manifest.savedAt, pets: manifest.pets, proofs }
}

/** A file from the current copy, or null if it isn't in it or can't be read. */
export async function savedFile(path: string): Promise<Blob | null> {
  try {
    const manifest = await readManifest()
    const file = manifest && (await readFile(manifest, path))
    return file && (await digest(file)) === manifest.files[placeOf(manifest, path)!] ? file : null
  } catch {
    return null
  }
}

async function makeCopy(): Promise<SavedCopy> {
  if (!globalThis.caches) throw new Error("This browser doesn't let the app save files.")
  const pets = await apiFetch<Pet[]>('/pets')
  const older = await readManifest()
  const name = `${COPY}${Date.now()}-${Math.random().toString(36).slice(2)}`
  const files: Manifest['files'] = {}
  try {
    const cache = await caches.open(name)
    /** Writes a file and reads it back. */
    const keep = async (path: string, blob: Blob, sum: string) => {
      await cache.put(`/api${path}`, new Response(blob, { headers: { 'Content-Type': blob.type } }))
      const back = await cache.match(`/api${path}`)
      if (!back || (await digest(await back.blob())) !== sum) throw damaged()
      files[path] = sum
    }
    /** A file that never changes, so an older copy's will do. `sum` is the server's, if it has one. */
    const keepFixed = async (path: string, sum?: string) => {
      if (Object.hasOwn(files, path)) return
      const kept = older && (await readFile(older, path))
      const known = sum ?? older?.files[path]
      if (kept && (await digest(kept)) === known) return keep(path, kept, known)
      const blob = await apiBlob(path)
      const found = await digest(blob)
      if (sum !== undefined && found !== sum) throw damaged()
      await keep(path, blob, found)
    }

    for (const { id } of pets) {
      const proof = await apiFetch<Proof>(proofPath(id))
      const text = new Blob([JSON.stringify(proof)], { type: 'application/json' })
      await keep(proofPath(id), text, await digest(text))
      const summary = await apiBlob(summaryPath(id))
      await keep(summaryPath(id), summary, await digest(summary))
      for (const file of filesOf(proof)) {
        await keepFixed(originalPath(file.id), file.sha256)
        for (let page = 1; page <= file.images; page++) await keepFixed(pagePath(file.id, page))
      }
    }

    const manifest: Manifest = { cache: name, savedAt: new Date().toISOString(), pets, files }
    const current = await caches.open(CURRENT)
    // From here on this is the copy that counts.
    await current.put(ENTRY, Response.json(manifest))
  } catch (error) {
    // The last write may have worked even if it threw, and a current copy must stay.
    const isCurrent = await caches
      .match(ENTRY, { cacheName: CURRENT })
      .then((answer) => answer?.json())
      .then((manifest) => manifest?.cache === name)
      .catch(() => true)
    if (!isCurrent) await caches.delete(name).catch(() => false)
    throw error
  }
  // Also what an earlier try left behind if the app was closed halfway.
  for (const each of await caches.keys().catch(() => [])) {
    if (each.startsWith(COPY) && each !== name) await caches.delete(each).catch(() => false)
  }
  const copy = await readCopy()
  if (!copy) throw damaged()
  return copy
}

/** Only one tab at a time, or one would delete what the other is still writing. */
function alone<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request('proof', work) as Promise<T>) : work()
}

let running: Promise<void> | null = null
let again = false

async function run(): Promise<void> {
  if (state.get().copy === undefined) {
    state.set({ ...state.get(), copy: await readCopy().catch(() => null) })
  }
  state.set({ ...state.get(), saving: true })
  do {
    again = false
    try {
      const copy = await alone(makeCopy)
      state.set({ ...state.get(), copy, problem: null })
    } catch (error) {
      // What was there may have been cleared since.
      const copy = await readCopy().catch(() => null)
      state.set({ ...state.get(), copy, problem: error as Error })
    }
  } while (again)
  state.set({ ...state.get(), saving: false })
}

/**
 * Saves every pet's proof. It never rejects: how it went is in `useSavedProof`. Asked again while
 * it is busy, it starts over afterwards, because it may have missed what just changed.
 */
export function sync(): Promise<void> {
  if (running) again = true
  else running = run().finally(() => (running = null))
  return running!
}

/** How long to wait after a change, in ms, since several often come together. */
const SETTLE = 500

/** Saves now, on coming back to the app and after every change. Call it once. */
export function keepProof(): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  void sync()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync()
  })
  savedChange.watch(() => {
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), SETTLE)
  })
}

/** Why it couldn't be saved, in words for the person holding the phone. */
export function reasonFor(problem: Error): string {
  if (problem.name === 'QuotaExceededError') return 'This phone is full. Free up some space.'
  if (problem instanceof DOMException) return "This browser doesn't let the app save files."
  return problem.message
}
