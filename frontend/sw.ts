/**
 * The service worker. It does one thing: open the app with no connection. Saved vaccine proof is
 * read by the page itself, so everything under `/api` goes straight to the network.
 */
export {}

declare const self: ServiceWorkerGlobalScope
/** Filled in by sw-plugin.ts: every file of the build, and a name that changes when they do. */
declare const __FILES__: string[]
declare const __VERSION__: string

const FILES = __FILES__
const PREFIX = 'app-'
const CACHE = PREFIX + __VERSION__
/** Paths that belong to the server, as in its frontend.py. */
const SERVER = /^\/(api|calendar|healthz)(\/|$)/

/** Saves every file or, if one can't be had, none. Then the browser tries again later. */
async function save(): Promise<void> {
  const cache = await caches.open(CACHE)
  try {
    await Promise.all(
      FILES.map(async (path) => {
        // A redirect could lead to Cloudflare's login page, which must never be saved as the app.
        const response = await fetch(path, { cache: 'no-cache', redirect: 'manual' })
        if (!response.ok || response.redirected) throw new Error(`${path} can't be saved`)
        await cache.put(path, response)
      }),
    )
  } catch (error) {
    await caches.delete(CACHE)
    throw error
  }
}

async function fromCache(path: string, request: Request): Promise<Response> {
  // There is one version of each file, whatever a proxy says that it varies by.
  const saved = await caches.match(path, { cacheName: CACHE, ignoreVary: true })
  return saved ?? fetch(request)
}

// It doesn't skip waiting: a new version takes over once every page of the old one is closed, so
// what is being typed is safe.
self.addEventListener('install', (event) => event.waitUntil(save()))

self.addEventListener('activate', (event) => {
  const clean = async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
    }
  }
  event.waitUntil(clean())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  if (request.method !== 'GET' || origin !== self.location.origin || SERVER.test(pathname)) return
  // At once and without asking the server, so that weak signal is as fast as none.
  if (request.mode === 'navigate') event.respondWith(fromCache('/', request))
  else if (FILES.includes(pathname)) event.respondWith(fromCache(pathname, request))
})
