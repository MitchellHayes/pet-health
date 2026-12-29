import { ApiError, apiFetch, mayHaveHappened, send, SessionExpiredError } from '../api'

/** Whether there is nothing at the address. One that can't be an id at all is refused with 422. */
export function isMissing(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 422)
}

/**
 * Deletes what is at `path`, or finds that it has gone already, which is what was wanted. If the
 * answer is lost it looks whether it is still there. `onUnsure` hears that it may have worked.
 */
export async function deleteOnce(path: string, query = '', onUnsure?: () => void): Promise<void> {
  try {
    await send('DELETE', `${path}${query}`)
    return
  } catch (error) {
    if (isMissing(error)) return
    if (!mayHaveHappened(error)) throw error
    onUnsure?.()
  }
  try {
    await apiFetch(path)
  } catch (error) {
    if (isMissing(error)) return
    if (error instanceof SessionExpiredError) throw error
    throw new Error("Couldn't confirm it was deleted. Try again when you are back online.")
  }
  // The server may not be done with it yet, so this is all that can be said.
  throw new Error("Couldn't confirm it was deleted, and it is still here so far. Try again.")
}
