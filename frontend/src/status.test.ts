import { afterEach, expect, test, vi } from 'vitest'

import cases from '../../shared/status-cases.json'
import { statusOn, todayIn } from './status'

afterEach(() => vi.unstubAllEnvs())

test.each(cases)('$name: $status', ({ next_due, ever_given, today, status }) => {
  expect(statusOn(next_due, ever_given, today)).toBe(status)
})

test.each([
  ['just before midnight', '2027-01-01T04:59:59Z', '2026-12-31'],
  ['just after midnight', '2027-01-01T05:00:00Z', '2027-01-01'],
  ['just before midnight in summer', '2027-07-01T03:59:59Z', '2027-06-30'],
  ['just after midnight in summer', '2027-07-01T04:00:00Z', '2027-07-01'],
])('the day in New York %s, on a phone in Auckland', (_, now, day) => {
  vi.stubEnv('TZ', 'Pacific/Auckland')
  expect(new Date(now).getTimezoneOffset()).toBeLessThan(-600)
  expect(todayIn('America/New_York', new Date(now))).toBe(day)
})
