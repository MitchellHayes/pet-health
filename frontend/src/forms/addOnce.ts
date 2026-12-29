import {
  ApiError,
  apiFetch,
  isConflict,
  mayHaveHappened,
  send,
  SessionExpiredError,
} from '../api'
import { reloadShown } from '../useLoad'

/** The names of the adds that may have worked. They are kept with what was typed, by `useDraft`. */
type Tries = { tries(): string[]; setTries(names: string[]): void }

const isSameName = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase()

/** Whether an add by this name may have worked. */
export function isUnresolved(tries: Tries, name: string): boolean {
  return tries.tries().some((tried) => isSameName(tried, name))
}

type Row = {
  id: number
  name: string
  kind?: string
  active?: boolean
  latest_events?: { given_on: string }[]
}

/**
 * Adds a pet or care item, unless there is one by that name already, however it got there. `path`
 * lists what is there, and adds to it. If this form's own try, which got no answer, turns out to
 * have worked, that is what it gives. Otherwise `taken` says where the one with the name is.
 */
export async function addOnce<T extends Row>(
  path: string,
  typed: { name: string; kind?: string } & Record<string, unknown>,
  tries: Tries,
  taken: (row: T) => string,
): Promise<T> {
  // As the server stores it, to compare with.
  const body = Object.fromEntries(
    Object.entries(typed).map(([key, value]) => [
      key,
      typeof value === 'string' ? value.trim() : value,
    ]),
  )
  const name = typed.name.trim()
  // A row has no such field. It shows as the item's first event.
  const { last_given_on: given, ...fields } = body

  /** The one that is there already, if it is what this form added. Any other is refused. */
  async function find(): Promise<T | undefined> {
    const rows = await apiFetch<T[]>(path).catch((error: unknown) => {
      if (error instanceof SessionExpiredError) throw error
      // A plain error, because nothing was sent just now that may have been saved.
      throw new Error(
        mayHaveHappened(error) && isUnresolved(tries, name)
          ? `Couldn't confirm ${name} was added. Try again when you are back online.`
          : (error as Error).message,
      )
    })
    // A shot and a med may share a name. Pets have no kind.
    const named = rows.filter((row) => isSameName(row.name, name) && row.kind === typed.kind)
    if (named.length === 0) return undefined
    const same = named.find(
      (row) =>
        Object.entries(fields).every(([key, value]) => row[key as keyof T] === value) &&
        row.latest_events?.[0]?.given_on === given,
    )
    if (same && isUnresolved(tries, name)) return same
    // The screen may not show it yet.
    void reloadShown()
    const message = taken(named.find((row) => row.active) ?? named[0])
    throw new ApiError(409, message, { name: message })
  }

  const found = await find()
  if (found) return found

  const earlier = tries.tries()
  // Noted first, because signing in again can cut the save off before it is answered.
  tries.setTries([...earlier, name])
  try {
    return await send<T>('POST', path.split('?')[0], body)
  } catch (error) {
    if (!mayHaveHappened(error)) {
      tries.setTries(earlier)
      if (isConflict(error)) {
        // Added by someone else since `find` looked. It says where the one with the name is.
        const theirs = await find()
        if (theirs) return theirs
      }
      throw error
    }
    const added = await find()
    if (added) return added
    throw new Error(`Couldn't confirm ${name} was added, but it isn't saved so far. Try again.`)
  }
}
