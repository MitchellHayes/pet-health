/**
 * What the app remembers on this phone. Storage can be full or blocked, and even looking at
 * it can throw. Then nothing is remembered, and everything else goes on working.
 */

export function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Not remembered.
  }
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // It couldn't be read either.
  }
}

function slot(key: string) {
  return {
    get: () => read(key),
    set: (value: string) => write(key, value),
    clear: () => remove(key),
  }
}

/** The clinic on the last record saved, to start the next one with. */
export const lastClinic = slot('last-clinic')

/** The id of the dog whose proof was shown last. */
export const lastProof = slot('last-proof')

/** The page to go back to after signing in, as a path with its search part. */
export const returnTo = slot('return-to')

/** Where and when something was last typed: the address, as in `returnTo`, and a time in ms. */
export const lastTyped = {
  get(): { address: string; at: number } | null {
    try {
      const found = JSON.parse(read('last-typed') ?? 'null')
      return typeof found?.address === 'string' && typeof found.at === 'number' ? found : null
    } catch {
      return null
    }
  },
  set: (address: string, at: number) => write('last-typed', JSON.stringify({ address, at })),
  clear: () => remove('last-typed'),
}

/** What has been typed into a form, under a key for each form. */
export const draft = {
  get<T>(key: string): T | null {
    try {
      return JSON.parse(read(`draft:${key}`) ?? 'null') as T | null
    } catch {
      return null
    }
  },
  set(key: string, value: unknown): void {
    write(`draft:${key}`, JSON.stringify(value))
  },
  clear(key: string): void {
    remove(`draft:${key}`)
  },
  clearAll(): void {
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith('draft:')) remove(key)
    } catch {
      // Nothing could be stored either.
    }
  },
}
