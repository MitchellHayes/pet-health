/** The `state` of a link to a form or a file: where closing it leads, and what was open there. */
type From = { closeTo: string; closeState?: unknown }

/** For a link on a dog's page to the Add screen, so that closing it comes back there. */
export const openedFrom = (dogId: number | string): From => ({ closeTo: `/dogs/${dogId}` })

/** Where closing the Add screen leads. After signing in again nothing is known of that. */
export function closeTo(state: unknown): string {
  return (state as From | null)?.closeTo ?? '/'
}

/** Where a record or file was opened, if that is known, as what a link there needs. */
export function cameFrom(state: unknown): { to: string; state?: unknown } | undefined {
  const from = state as Partial<From> | null
  return from?.closeTo === undefined ? undefined : { to: from.closeTo, state: from.closeState }
}
