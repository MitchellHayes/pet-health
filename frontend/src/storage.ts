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

/** The id of the pet whose proof was shown last. */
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

/** Typing that was left behind by a restart: where, when in ms, and every draft as stored. */
export type Unfinished = { address: string; at: number; drafts: Record<string, unknown> }

export const unfinished = {
  get(): Unfinished | null {
    try {
      const found = JSON.parse(read('unfinished') ?? 'null')
      const isWhole = typeof found?.address === 'string' && typeof found.at === 'number'
      return isWhole && typeof found.drafts === 'object' ? found : null
    } catch {
      return null
    }
  },
  set: (value: Unfinished) => write('unfinished', JSON.stringify(value)),
  clear: () => remove('unfinished'),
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
  /** Every form's, by its key. */
  all(): Record<string, unknown> {
    try {
      const keys = Object.keys(localStorage).filter((key) => key.startsWith('draft:'))
      return Object.fromEntries(keys.map((key) => [key.slice(6), draft.get(key.slice(6))]))
    } catch {
      return {}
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
