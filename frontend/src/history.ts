import type { CareEvent, CareItem, Kind, Visit } from './types'
import { capital, who } from './words'

export type HistoryRecord = {
  to: string
  title: string
  /** What differs from the others of that day, or isn't there for all of them. */
  detail: string
  file: number | null
}

export type HistoryDay = {
  day: string
  records: HistoryRecord[]
  /** What is the same for all of the day's records, said once. */
  note: string
  /** The one file that every record of the day has. */
  file: number | null
}

type Entry = {
  day: string
  to: string
  title: string
  kind: Kind | 'visit' | null
  clinic: string | null
  /** Nobody knows who added a visit: it isn't recorded. */
  by: string | null
  file: number | null
}

/**
 * Every event and visit, newest day first. Within a day visits come first, and each sort is in the
 * order the server lists it. Two events of one item on one day are both there.
 */
export function historyByDay(items: CareItem[], events: CareEvent[], visits: Visit[]): HistoryDay[] {
  const entries: Entry[] = [
    ...visits.map((visit) => ({
      day: visit.visited_on,
      to: `/visits/${visit.id}`,
      title: visit.reason || 'Visit',
      kind: 'visit' as const,
      clinic: visit.clinic,
      by: null,
      file: visit.document_id,
    })),
    ...events.map((event) => {
      // An item added while the screen was loading may be missing from the list.
      const item = items.find((each) => each.id === event.care_item_id)
      return {
        day: event.given_on,
        to: `/events/${event.id}`,
        title: item?.name ?? 'Vaccine or med',
        kind: item?.kind ?? null,
        clinic: event.clinic,
        by: event.created_by,
        file: event.document_id,
      }
    }),
  ]
  const days = [...new Set(entries.map((each) => each.day))].sort().reverse()
  return days.map((day) => {
    const ofDay = entries.filter((each) => each.day === day)
    const added = ofDay.filter((each) => each.by !== null)
    const clinic = shared(ofDay.map((each) => each.clinic))
    const by = shared(added.map((each) => each.by))
    return {
      day,
      records: ofDay.map((each) => ({
        to: each.to,
        title: each.title,
        detail: capital(
          [
            clinic === null && each.clinic,
            by === null && each.by !== null && `added by ${who(each.by)}`,
          ]
            .filter(Boolean)
            .join(', '),
        ),
        file: each.file,
      })),
      note: [
        clinic,
        by !== null && `${added.length < ofDay.length ? `${nounOf(added)} added` : 'Added'} by ${who(by)}`,
      ]
        .filter(Boolean)
        .join('. '),
      file: shared(ofDay.map((each) => each.file)),
    }
  })
}

/** The value that all of them have, or null if they differ or one has none. */
function shared<T>(values: (T | null)[]): T | null {
  const [first] = values
  return first !== undefined && values.every((each) => each === first) ? first : null
}

/** What was added, for a day with a visit, so that the visit isn't credited to anyone. */
function nounOf(added: Entry[]): string {
  const kinds = new Set(added.map((each) => each.kind))
  if (kinds.has(null)) return added.length === 1 ? 'Record' : 'Records'
  if (kinds.size > 1) return 'Vaccines and meds'
  const noun = kinds.has('shot') ? 'Vaccine' : 'Med'
  return added.length === 1 ? noun : `${noun}s`
}
