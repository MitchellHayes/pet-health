import { useRef } from 'react'

import { apiFetch, send, SessionExpiredError } from '../api'
import { mayHaveHappened } from '../markGiven'

/**
 * Adds a dog or care item without adding it twice. If a try gets no clear answer, the list says
 * whether it was added after all, and is asked again before any other try. `path` lists what is
 * there, and adds to it.
 */
export function useAddOnce<T extends { id: number; name: string }>(path: string) {
  // The ids from before the first try, so that something older by the same name isn't mistaken
  // for it, and the names of the tries that may have worked.
  const before = useRef(new Set<number>())
  const unresolved = useRef<string[]>([])

  /** What an earlier try added, if anything. */
  async function find(body: object): Promise<T | undefined> {
    const rows = await apiFetch<T[]>(path)
    const added = rows.filter(
      ({ id, name }) => !before.current.has(id) && unresolved.current.includes(name),
    )
    const same = added.find((row) =>
      Object.entries(body).every(([key, value]) => row[key as keyof T] === value),
    )
    if (added.length > 0 && !same) {
      throw new Error(
        `${added[0].name} has already been added, with different details. You can change it in Settings.`,
      )
    }
    return same
  }

  async function add(typed: { name: string } & Record<string, unknown>): Promise<T> {
    // As the server stores it, to compare with.
    const body = Object.fromEntries(
      Object.entries(typed).map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() : value,
      ]),
    )
    const name = typed.name.trim()
    const unsure = `Couldn't confirm ${name} was added. Try again when you are back online.`

    if (unresolved.current.length === 0) {
      const rows = await apiFetch<T[]>(path).catch(notSent)
      before.current = new Set(rows.map(({ id }) => id))
    } else {
      const found = await find(body).catch((error) => notSent(error, unsure))
      if (found) return found
    }

    try {
      return await send<T>('POST', path.split('?')[0], body)
    } catch (error) {
      if (!mayHaveHappened(error)) throw error
      unresolved.current.push(name)
      const found = await find(body).catch((problem) => notSent(problem, unsure))
      if (found) return found
      throw new Error(`Couldn't confirm ${name} was added, but it isn't saved so far. Try again.`)
    }
  }

  return {
    add,
    /** Whether an earlier try may have worked. */
    isUnresolved: () => unresolved.current.length > 0,
  }
}

/**
 * Passes on why the list couldn't be read, as an error that `mayHaveHappened` doesn't take for
 * a lost save.
 */
function notSent(error: unknown, message?: string): never {
  if (error instanceof SessionExpiredError) throw error
  throw new Error(mayHaveHappened(error) && message ? message : (error as Error).message)
}
