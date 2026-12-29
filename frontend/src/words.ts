import { daysBetween, longDay } from './dates'
import type { CareItem, ProofVaccine, Unit } from './types'

/** `today`, `tomorrow`, `in 4 days` or `Overdue by 1 day`. */
export function inDays(days: number): string {
  if (days < 0) return `Overdue by ${count(-days, 'day')}`
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

/** Where an item stands. The status is the server's; only the wording is worked out here. */
export function statusText(item: Pick<CareItem, 'status' | 'next_due'>, today: string): string {
  const { status, next_due: due } = item
  if (status === 'date_needed' || due === null) return 'Date needed'
  const days = daysBetween(today, due)
  // A status from before midnight can be a day behind.
  if (status === 'overdue' || days < 0) return `Overdue ${count(-days, 'day')}`
  if (status === 'due_soon') return `Due ${inDays(days)}`
  if (status === 'current') return `Until ${longDay(due)}`
  return `No record yet, due ${longDay(due)}`
}

type Given = Pick<ProofVaccine, 'status' | 'next_due' | 'events'>

/** Where a vaccine stands, for whoever asks for proof. They need the date, not the days left. */
export function proofText({ status, next_due: due, events }: Given, today: string): string {
  if (events.length === 0) return 'No record'
  if (status === 'date_needed' || due === null) return 'Date needed'
  if (status === 'overdue') return `Expired ${longDay(due)}`
  return due === today ? 'Due today' : `Until ${longDay(due)}`
}

/** The same for rabies, in a line and what to set in large type after it. */
export function rabiesText(
  { status, next_due: due, events }: Given,
  today: string,
): { lead: string; main?: string } {
  if (events.length === 0) {
    const when = status === 'overdue' ? 'Was due' : 'Due'
    return { lead: 'No rabies vaccine yet', main: due ? `${when} ${longDay(due)}` : undefined }
  }
  if (status === 'date_needed' || due === null) return { lead: 'Rabies has no due date' }
  if (status === 'overdue') return { lead: 'Rabies expired on', main: longDay(due) }
  if (due === today) return { lead: 'Rabies is due', main: 'today' }
  return { lead: 'Rabies is current until', main: longDay(due) }
}

/** `Every month` or `Every 3 months`. */
export function repeatText(every: number, unit: Unit): string {
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`
}

/** The part of an email address before the `@`. */
export function who(email: string): string {
  return email.split('@')[0]
}

/** `1 day` or `2 days`. */
export function count(number: number, noun: string): string {
  return `${number} ${noun}${number === 1 ? '' : 's'}`
}

/** `A`, `A and B` or `A, B and C`. */
export function join(names: string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}
