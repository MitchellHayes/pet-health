import { describe, expect, it } from 'vitest'

import type { Status } from './types'
import { inDays, repeatText, statusText, who } from './words'

describe('inDays', () => {
  it.each([
    [-6, 'Overdue by 6 days'],
    [-1, 'Overdue by 1 day'],
    [0, 'today'],
    [1, 'tomorrow'],
    [4, 'in 4 days'],
  ])('says %i as "%s"', (days, words) => {
    expect(inDays(days)).toBe(words)
  })
})

describe('statusText', () => {
  it.each<[Status, string | null, string]>([
    ['overdue', '2027-01-09', 'Overdue 6 days'],
    ['overdue', '2027-01-14', 'Overdue 1 day'],
    // Loaded before midnight, so the status is a day behind.
    ['due_soon', '2027-01-14', 'Overdue 1 day'],
    ['due_soon', '2027-01-15', 'Due today'],
    ['due_soon', '2027-01-16', 'Due tomorrow'],
    ['due_soon', '2027-01-29', 'Due in 14 days'],
    ['current', '2029-10-14', 'Until Oct 14, 2029'],
    ['date_needed', null, 'Date needed'],
    ['not_given', '2027-03-03', 'Not given yet, due Mar 3, 2027'],
  ])('for %s with %s is "%s"', (status, next_due, words) => {
    expect(statusText({ status, next_due }, '2027-01-15')).toBe(words)
  })
})

describe('repeatText', () => {
  it('leaves out a one', () => {
    expect(repeatText(1, 'month')).toBe('Every month')
  })

  it('counts more than one', () => {
    expect(repeatText(3, 'month')).toBe('Every 3 months')
  })
})

describe('who', () => {
  it('is the part of the email before the @', () => {
    expect(who('sam@example.com')).toBe('sam')
  })
})
