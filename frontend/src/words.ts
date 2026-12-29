import { daysBetween, longDay } from './dates'
import type { CareItem, Unit } from './types'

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
