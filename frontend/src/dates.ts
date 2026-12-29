/**
 * Dates written YYYY-MM-DD, in words. They are read and shown in UTC, because reading one in
 * the phone's own time zone can move it to the day before.
 */

const DAY_MS = 24 * 60 * 60 * 1000

function format(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(day))
}

/** `Jan 1` */
export function shortDay(day: string): string {
  return format(day, { month: 'short', day: 'numeric' })
}

/** `Jan 1, 2027` */
export function longDay(day: string): string {
  return format(day, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** The day of a moment written with its time, where the phone is: `Jan 1, 2027` */
export function longDate(moment: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(moment))
}

/** A moment written with its time, where the phone is: `Jan 1 at 7:42 PM` */
export function moment(written: string): string {
  const date = new Date(written)
  const time = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }).format(date)
  const day = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    // Only when it could be mistaken.
    year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  }).format(date)
  return `${day} at ${time}`
}

/** `Jan 1`, or `Jan 1, 2028` if it is over a month away and in another year than today. */
export function nearDay(day: string, today: string): string {
  const isClear = day.slice(0, 4) === today.slice(0, 4) || Math.abs(daysBetween(today, day)) <= 30
  return isClear ? shortDay(day) : longDay(day)
}

/** `January 1` */
export function monthDay(day: string): string {
  return format(day, { month: 'long', day: 'numeric' })
}

/** The day that comes so many days later. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10)
}

/** `Friday, January 1` */
export function fullDay(day: string): string {
  return format(day, { weekday: 'long', month: 'long', day: 'numeric' })
}

/** How many days `to` is after `from`. Negative if it is before. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS
}

/** `7 months old`, `1.5 years old`, or empty when there is no birth date. */
export function age(birthDate: string | null, isEstimate: boolean, today: string): string {
  if (birthDate === null) return ''
  const months = fullMonths(birthDate, today)
  if (months < 1) return 'Under a month old'
  const about = isEstimate ? 'About ' : ''
  if (months < 12) return `${about}${months} ${months === 1 ? 'month' : 'months'} old`
  const years = Math.floor(months / 6) / 2
  return `${about}${years} ${years === 1 ? 'year' : 'years'} old`
}

/**
 * `33 days left`, `4 months left` or `2.5 years left`. Rounded down, so that it never promises
 * more time than there is.
 */
export function timeLeft(due: string, today: string): string {
  const say = (number: number, unit: string) => `${number} ${unit}${number === 1 ? '' : 's'} left`
  const months = fullMonths(today, due)
  if (months < 2) return say(daysBetween(today, due), 'day')
  return months < 24 ? say(months, 'month') : say(Math.floor(months / 6) / 2, 'year')
}

function fullMonths(from: string, to: string): number {
  const start = new Date(from)
  const end = new Date(to)
  const months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth()
  return end.getUTCDate() < start.getUTCDate() ? months - 1 : months
}
