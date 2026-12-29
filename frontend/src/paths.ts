/** Where files are in the API, and screens in the app that several others lead to. */

/** Where the picture of a page is, counted from 1. */
export const pagePath = (id: number, page: number) => `/documents/${id}/pages/${page}`

/** Where the file itself is, as it was uploaded. */
export const originalPath = (id: number) => `/documents/${id}/file`

/** Where a dog's summary PDF is. */
export const summaryPath = (dogId: number) => `/dogs/${dogId}/vaccine-summary.pdf`

/** Where a dog's full history is. */
export const historyPath = (dogId: number) => `/dogs/${dogId}/history`

/** Where a med's doses are, in that history. */
export const dosesPath = ({ id, dog_id }: { id: number; dog_id: number }) =>
  `${historyPath(dog_id)}?show=meds#item-${id}`
