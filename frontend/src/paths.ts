/** Where files are in the API, and screens in the app that several others lead to. */

/** Where the picture of a page is, counted from 1. */
export const pagePath = (id: number, page: number) => `/documents/${id}/pages/${page}`

/** Where the file itself is, as it was uploaded. */
export const originalPath = (id: number) => `/documents/${id}/file`

/** Where a pet's summary PDF is. */
export const summaryPath = (petId: number) => `/pets/${petId}/vaccine-summary.pdf`

/**
 * The pet that the search part of an address names. An address from when there were only dogs has
 * another name for it, and can still be in a bookmark or with typing that was left behind.
 */
export const petIn = (params: URLSearchParams) => params.get('pet') ?? params.get('dog')

/** Where a pet's full history is. */
export const historyPath = (petId: number) => `/pets/${petId}/history`

/** Where a med's doses are, in that history. */
export const dosesPath = ({ id, pet_id }: { id: number; pet_id: number }) =>
  `${historyPath(pet_id)}?show=meds#item-${id}`
