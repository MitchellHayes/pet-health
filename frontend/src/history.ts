import type { CareEvent, CareItem, Kind, Visit } from './types'
import { capital, count, who } from './words'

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

/** Whether a med is given again and again, so that its doses would soon be all there is. */
export const isRepeating = (item: CareItem | undefined) =>
  item?.kind === 'med' && item.repeat_every !== null

/** The latest days, without the doses of repeating meds. */
export function recentDays(
  items: CareItem[],
  events: CareEvent[],
  visits: Visit[],
  most: number,
): HistoryDay[] {
  const repeating = new Set(items.filter(isRepeating).map((item) => item.id))
  const others = events.filter((event) => !repeating.has(event.care_item_id))
  return historyByDay(items, others, visits).slice(0, most)
}

/** With fewer doses of one med than this in a year, each stays with the other records of its day. */
const DOSES = 3

export type YearRow =
  | { doses?: undefined; day: HistoryDay }
  /** All the doses of a repeating med in that year, newest first. */
  | { doses: CareEvent[]; item: CareItem }

export type HistoryYear = {
  year: string
  /** What is in it: `1 visit, 3 vaccines, 12 doses`. */
  summary: string
  rows: YearRow[]
}

/** Every event and visit by year, newest first. */
export function historyByYear(
  items: CareItem[],
  events: CareEvent[],
  visits: Visit[],
): HistoryYear[] {
  const all = [...events.map((each) => each.given_on), ...visits.map((each) => each.visited_on)]
  const years = [...new Set(all.map(yearOf))].sort().reverse()
  return years.map((year) => {
    const given = events.filter((each) => yearOf(each.given_on) === year)
    const visited = visits.filter((each) => yearOf(each.visited_on) === year)
    const joined = items
      .filter(isRepeating)
      .map((item) => ({ item, doses: newestFirst(given.filter((each) => each.care_item_id === item.id)) }))
      .filter(({ doses }) => doses.length >= DOSES)
    const isJoined = (event: CareEvent) => joined.some(({ item }) => item.id === event.care_item_id)
    const days = historyByDay(items, given.filter((each) => !isJoined(each)), visited)
    const rows: YearRow[] = [...days.map((day) => ({ day })), ...joined]
    const latest = (row: YearRow) => (row.doses ? row.doses[0].given_on : row.day.day)
    return {
      year,
      summary: summaryOf(items, given, visited),
      rows: rows.sort((a, b) => latest(b).localeCompare(latest(a))),
    }
  })
}

function summaryOf(items: CareItem[], events: CareEvent[], visits: Visit[]): string {
  const kinds = events.map((event) => items.find((item) => item.id === event.care_item_id)?.kind)
  const parts: [number, string][] = [
    [visits.length, 'visit'],
    [kinds.filter((kind) => kind === 'shot').length, 'vaccine'],
    [kinds.filter((kind) => kind === 'med').length, 'dose'],
    // Of an item that was added while the screen was loading.
    [kinds.filter((kind) => kind === undefined).length, 'record'],
  ]
  return parts
    .filter(([number]) => number > 0)
    .map(([number, noun]) => count(number, noun))
    .join(', ')
}

/**
 * The items of a kind that have records, with those newest first. Rabies comes first, then meds
 * that repeat, and the rest by name. Items that are no longer tracked keep their place.
 */
export function historyByItem(
  items: CareItem[],
  events: CareEvent[],
  kind: Kind,
): { item: CareItem; events: CareEvent[] }[] {
  const isFirst = (item: CareItem) => item.is_rabies || isRepeating(item)
  return items
    .filter((item) => item.kind === kind)
    .map((item) => ({ item, events: newestFirst(events.filter((each) => each.care_item_id === item.id)) }))
    .filter((each) => each.events.length > 0)
    .sort(
      ({ item: a }, { item: b }) =>
        Number(isFirst(b)) - Number(isFirst(a)) || a.name.localeCompare(b.name) || a.id - b.id,
    )
}

/** An item's records by year, newest first. */
export function eventsByYear(events: CareEvent[]): { year: string; events: CareEvent[] }[] {
  const years = [...new Set(events.map((each) => yearOf(each.given_on)))].sort().reverse()
  return years.map((year) => ({
    year,
    events: newestFirst(events.filter((each) => yearOf(each.given_on) === year)),
  }))
}

/** `95 records since 2025` */
export function totalText(events: CareEvent[], visits: Visit[]): string {
  const years = [...events.map((each) => each.given_on), ...visits.map((each) => each.visited_on)].map(yearOf)
  if (years.length === 0) return ''
  return `${count(years.length, 'record')} since ${years.sort()[0]}`
}

const yearOf = (day: string) => day.slice(0, 4)

const newestFirst = (events: CareEvent[]) =>
  [...events].sort((a, b) => b.given_on.localeCompare(a.given_on) || b.id - a.id)
