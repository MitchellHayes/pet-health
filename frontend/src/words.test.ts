import { describe, expect, it } from 'vitest'

import type { CareEvent, Status } from './types'
import { currentText, inDays, medText, repeatText, vaccineText, who, yearLeft } from './words'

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

describe('vaccineText', () => {
  it.each<[Status, string | null, 'given' | 'never', string, string?]>([
    ['overdue', '2027-01-09', 'given', 'Expired Jan 9'],
    ['overdue', '2026-12-22', 'given', 'Expired Dec 22'],
    ['overdue', '2026-11-22', 'given', 'Expired Nov 22, 2026'],
    // Loaded before midnight, so the status is a day behind.
    ['due_soon', '2027-01-14', 'given', 'Expired Jan 14'],
    ['due_soon', '2027-01-15', 'given', 'Due today'],
    ['due_soon', '2027-01-16', 'given', '1 day left', 'Until Jan 16, 2027'],
    ['due_soon', '2027-01-29', 'given', '14 days left', 'Until Jan 29, 2027'],
    ['current', '2027-10-14', 'given', '8 months left', 'Until Oct 14, 2027'],
    ['date_needed', null, 'given', 'Date needed'],
    ['date_needed', null, 'never', 'Date needed'],
    // Nothing was given, so nothing can expire.
    ['overdue', '2027-01-09', 'never', 'No record, was due Jan 9'],
    ['due_soon', '2027-01-15', 'never', 'No record, due today'],
    ['due_soon', '2027-01-29', 'never', 'No record, due Jan 29'],
    ['not_given', '2028-03-03', 'never', 'No record, due Mar 3, 2028'],
  ])('for %s with %s, %s, is "%s"', (status, next_due, given, words, until) => {
    const latest_events = given === 'given' ? [{} as CareEvent] : []
    expect(vaccineText({ status, next_due, latest_events }, '2027-01-15')).toEqual({ words, until })
  })
})

describe('yearLeft', () => {
  it.each([
    ['2027-01-15', 0],
    ['2027-03-29', 0.2],
    ['2028-01-15', 1],
    ['2030-01-15', 1],
    ['2027-01-14', null],
    [null, null],
  ])('until %s is %s', (due, left) => expect(yearLeft(due, '2027-01-15')).toBe(left))
})

describe('medText', () => {
  it.each<[Status, string | null, string]>([
    ['overdue', '2027-01-09', 'overdue 6 days'],
    ['overdue', '2027-01-14', 'overdue 1 day'],
    ['due_soon', '2027-01-15', 'due today'],
    ['due_soon', '2027-02-01', 'next Feb 1'],
    ['current', '2028-02-01', 'next Feb 1, 2028'],
    ['date_needed', null, 'date needed'],
  ])('for %s with %s is "%s"', (status, next_due, words) => {
    expect(medText({ status, next_due }, '2027-01-15')).toBe(words)
  })
})

describe('currentText', () => {
  it.each([
    [0, 0, 'No vaccines yet'],
    [0, 1, '0 of 1 current'],
    [1, 1, '1 of 1 current'],
    [1, 2, '1 of 2 current'],
    [2, 2, 'All 2 current'],
  ])('for %i of %i is "%s"', (ok, total, words) => expect(currentText(ok, total)).toBe(words))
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
