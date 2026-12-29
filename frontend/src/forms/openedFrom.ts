/** The `state` of a link on a dog's page to the Add screen, so that closing it comes back there. */
export const openedFrom = (dogId: number | string) => ({ closeTo: `/dogs/${dogId}` })

/** Where closing the Add screen leads. After signing in again nothing is known of that. */
export function closeTo(state: unknown): string {
  return (state as ReturnType<typeof openedFrom> | null)?.closeTo ?? '/'
}
