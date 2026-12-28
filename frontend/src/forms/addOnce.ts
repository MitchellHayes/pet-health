import { apiFetch, send, SessionExpiredError } from '../api'
import { mayHaveHappened } from '../markGiven'
import { reloadShown } from '../useLoad'

/** An add that may have worked: its name, and the ids that were there before it. */
type Try = { name: string; before: number[] }
/** Where the tries are kept, which is with what was typed. `useDraft` gives one. */
type Tries = { tries<T>(): T[]; setTries(tries: unknown[]): void }

const isNamed = (name: string) => (other: { name: string }) =>
  other.name.toLowerCase() === name.trim().toLowerCase()

/** Whether an add by this name may have worked. */
export function isUnresolved(tries: Tries, name: string): boolean {
  return tries.tries<Try>().some(isNamed(name))
}

/**
 * Adds a dog or care item without adding it twice. If a try gets no clear answer, the list says
 * whether it was added after all, and is asked again before another try by that name. Another
 * name is another dog or item. `path` lists what is there, and adds to it.
 */
export async function addOnce<T extends { id: number; name: string }>(
  path: string,
  typed: { name: string } & Record<string, unknown>,
  tries: Tries,
): Promise<T> {
  // As the server stores it, to compare with.
  const body = Object.fromEntries(
    Object.entries(typed).map(([key, value]) => [
      key,
      typeof value === 'string' ? value.trim() : value,
    ]),
  )
  const name = typed.name.trim()
  const unsure = `Couldn't confirm ${name} was added. Try again when you are back online.`

  /** What the try added, if anything. */
  async function find({ before }: Try): Promise<T | undefined> {
    const rows = await apiFetch<T[]>(path).catch((problem) => notSent(problem, unsure))
    const added = rows.filter((row) => isNamed(name)(row) && !before.includes(row.id))
    const same = added.find((row) =>
      Object.entries(body).every(([key, value]) => row[key as keyof T] === value),
    )
    if (added.length > 0 && !same) {
      // So that it can be seen and picked.
      reloadShown()
      throw new Error(
        `${added[0].name} has already been added, with different details. You can change it in Settings.`,
      )
    }
    return same
  }

  const earlier = tries.tries<Try>()
  let attempt = earlier.find(isNamed(name))
  if (attempt) {
    const found = await find(attempt)
    if (found) return found
  } else {
    const rows = await apiFetch<T[]>(path).catch((problem) => notSent(problem))
    attempt = { name, before: rows.map(({ id }) => id) }
    // Noted first, because signing in again can cut the save off before it is answered.
    tries.setTries([...earlier, attempt])
  }

  try {
    return await send<T>('POST', path.split('?')[0], body)
  } catch (error) {
    if (!mayHaveHappened(error)) {
      tries.setTries(earlier)
      throw error
    }
    const found = await find(attempt)
    if (found) return found
    throw new Error(`Couldn't confirm ${name} was added, but it isn't saved so far. Try again.`)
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
