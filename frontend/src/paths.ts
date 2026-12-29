/** Where files are in the API. */

/** Where the picture of a page is, counted from 1. */
export const pagePath = (id: number, page: number) => `/documents/${id}/pages/${page}`

/** Where the file itself is, as it was uploaded. */
export const originalPath = (id: number) => `/documents/${id}/file`

/** Where a dog's summary PDF is. */
export const summaryPath = (dogId: number) => `/dogs/${dogId}/vaccine-summary.pdf`
