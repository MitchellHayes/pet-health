import { daysBetween, longDay, nearDay } from './dates'
import type { CareItem, Pet, ProofVaccine, Unit } from './types'

/** `today`, `tomorrow`, `in 4 days` or `Overdue by 1 day`. */
export function inDays(days: number): string {
  if (days < 0) return `Overdue by ${count(-days, 'day')}`
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  return `in ${days} days`
}

type Standing = Pick<CareItem, 'status' | 'next_due' | 'latest_events'>

/**
 * Where a vaccine stands, in one line. One that is due soon says the days that are left, and
 * `until` is then the date, for a screen reader. The status is the server's; only the wording is
 * worked out here. One with no record can't have expired.
 */
export function vaccineText(
  { status, next_due: due, latest_events: events }: Standing,
  today: string,
): { words: string; until?: string } {
  if (status === 'date_needed' || due === null) return { words: 'Date needed' }
  const days = daysBetween(today, due)
  if (events.length === 0) {
    if (days < 0) return { words: `No record, was due ${nearDay(due, today)}` }
    return { words: `No record, due ${days === 0 ? 'today' : nearDay(due, today)}` }
  }
  // A status from before midnight can be a day behind.
  if (status === 'overdue' || days < 0) return { words: `Expired ${nearDay(due, today)}` }
  if (days === 0) return { words: 'Due today' }
  const until = `Until ${longDay(due)}`
  return status === 'due_soon' ? { words: `${count(days, 'day')} left`, until } : { words: until }
}

/**
 * How much of the coming year a vaccine still counts, from 0 to 1. A year or more is 1. Null if it
 * has run out or has no date on record.
 */
export function yearLeft(due: string | null, today: string): number | null {
  if (due === null || due < today) return null
  return Math.min(daysBetween(today, due) / 365, 1)
}

/** When a med is due, after how often it repeats: `next Jan 1` or `overdue 6 days`. */
export function medText({ status, next_due: due }: Omit<Standing, 'latest_events'>, today: string): string {
  if (status === 'date_needed' || due === null) return 'date needed'
  const days = daysBetween(today, due)
  if (days < 0) return `overdue ${count(-days, 'day')}`
  return days === 0 ? 'due today' : `next ${nearDay(due, today)}`
}

/** How many of a pet's vaccines are current: `1 of 2 current` or `All 4 current`. */
export function currentText(ok: number, total: number): string {
  if (total === 0) return 'No vaccines yet'
  return ok === total && total > 1 ? `All ${total} current` : `${ok} of ${total} current`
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

/** The start of the line under a pet's name: its breed, or `Dog` or `Cat` if there is none. */
export function breedOf({ breed, species }: Pick<Pet, 'breed' | 'species'>): string {
  return breed || capital(species)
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

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
