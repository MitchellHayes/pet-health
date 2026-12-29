import { describe, expect, test } from 'vitest'

import type { Weight } from './types'
import { change, curve, scale, summary } from './weights'

/** Newest first, as the API lists them, from what is written here oldest first. */
function weights(...entries: [string, number][]): Weight[] {
  return entries
    .map(([weighed_on, weight_lb], index) => ({ id: index + 1, dog_id: 1, weighed_on, weight_lb }))
    .reverse()
}

describe('change', () => {
  test.each([
    ['none', weights(), ''],
    ['one', weights(['2026-11-28', 18.2]), ''],
    ['two equal', weights(['2026-11-28', 18.2], ['2026-12-28', 18.2]), 'Same as Nov 28'],
    ['rising', weights(['2026-11-28', 18.2], ['2026-12-28', 18.6]), 'Up 0.4 lb since Nov 28'],
    ['falling', weights(['2026-11-28', 18.6], ['2026-12-28', 17.35]), 'Down 1.25 lb since Nov 28'],
    [
      'only the last change',
      weights(['2026-01-02', 9], ['2026-11-28', 19], ['2026-12-28', 18]),
      'Down 1 lb since Nov 28',
    ],
    [
      'in another year',
      weights(['2025-11-28', 18.2], ['2026-12-28', 18.6]),
      'Up 0.4 lb since Nov 28, 2025',
    ],
    ['two on one day and none before', weights(['2026-12-28', 18.2], ['2026-12-28', 18.6]), ''],
    [
      'two on one day, against the day before that',
      weights(['2026-11-28', 18], ['2026-12-28', 18.2], ['2026-12-28', 18.6]),
      'Up 0.6 lb since Nov 28',
    ],
  ])('%s', (_, given, expected) => expect(change(given)).toBe(expected))
})

describe('summary', () => {
  test.each([
    ['none', weights(), 'No weights yet'],
    ['one', weights(['2026-12-28', 18.6]), 'Takumi weighed 18.6 pounds on Dec 28, 2026.'],
    [
      'two equal',
      weights(['2026-11-28', 18.6], ['2026-12-28', 18.6]),
      'Takumi weighed 18.6 pounds on Nov 28, 2026 and again on Dec 28, 2026.',
    ],
    [
      'rising',
      weights(['2026-01-02', 13.2], ['2026-12-28', 18.6]),
      "Takumi's weight rose from 13.2 pounds on Jan 2, 2026 to 18.6 pounds on Dec 28, 2026.",
    ],
    [
      'falling',
      weights(['2026-01-02', 18.6], ['2026-12-28', 13.2]),
      "Takumi's weight fell from 18.6 pounds on Jan 2, 2026 to 13.2 pounds on Dec 28, 2026.",
    ],
    [
      'going further in between',
      weights(['2026-01-02', 13.2], ['2026-06-02', 20], ['2026-12-28', 18.6]),
      "Takumi's weight rose from 13.2 pounds on Jan 2, 2026 to 18.6 pounds on Dec 28, 2026. In between it ranged from 13.2 to 20 pounds.",
    ],
    [
      'two on one day',
      weights(['2026-12-28', 18.2], ['2026-12-28', 18.6]),
      "Takumi's weight rose from 18.2 pounds to 18.6 pounds on Dec 28, 2026.",
    ],
    [
      'two equal on one day',
      weights(['2026-12-28', 18.6], ['2026-12-28', 18.6]),
      'Takumi weighed 18.6 pounds on Dec 28, 2026.',
    ],
  ])('%s', (_, given, expected) => expect(summary('Takumi', given)).toBe(expected))
})

describe('scale', () => {
  test('nothing to show', () => expect(scale([])).toEqual({ ticks: [], points: [] }))

  test('one point', () => {
    expect(scale(weights(['2026-12-28', 18.5]))).toEqual({
      ticks: [18, 19, 20],
      points: [{ x: 1, y: 0.25 }],
    })
  })

  test('equal values are level', () => {
    const { points } = scale(weights(['2026-11-28', 18.5], ['2026-12-28', 18.5]))
    expect(points).toEqual([{ x: 0, y: 0.25 }, { x: 1, y: 0.25 }])
  })

  test('two on one day are both there, in the order they were added', () => {
    const { points } = scale(weights(['2026-12-28', 18.5], ['2026-12-28', 19]))
    expect(points).toEqual([{ x: 1, y: 0.25 }, { x: 1, y: 0.5 }])
  })

  test('a gap twice as long is twice as wide', () => {
    const { points } = scale(weights(['2026-01-01', 10], ['2026-01-11', 11], ['2026-01-31', 12]))
    expect(points[1].x - points[0].x).toBeCloseTo(1 / 3)
    expect(points[2].x - points[1].x).toBeCloseTo(2 / 3)
  })

  test.each([
    [2.1, 4],
    [13.2, 18.6],
    [0.5, 300],
    [99, 101],
  ])('the ticks are even and hold everything from %d to %d', (low, high) => {
    const { ticks, points } = scale(weights(['2026-01-01', low], ['2026-12-28', high]))
    expect(ticks).toHaveLength(3)
    expect(ticks[0]).toBeLessThanOrEqual(low)
    expect(ticks[2]).toBeGreaterThanOrEqual(high)
    expect(ticks[2] - ticks[1]).toBe(ticks[1] - ticks[0])
    expect(points[0].y).toBeLessThan(points[1].y)
  })
})

describe('curve', () => {
  /** The heights the path goes through or is pulled towards: it can't leave the space they span. */
  const heights = (path: string) =>
    path.split(/(?=[MLC])/).map((part) =>
      part.slice(1).trim().split(' ').map(Number).filter((_, index) => index % 2 === 1),
    )

  test.each([
    ['rising ever slower', [0, 5, 8, 9]],
    ['a peak', [0, 10, 0]],
    ['a jump', [1, 1, 1, 50, 50]],
    ['up and down', [3, 9, 2, 2.5, 8, 1]],
  ])('%s stays between the points it joins', (_, values) => {
    const points = values.map((y, x) => ({ x: x * x, y }))
    const [, ...steps] = heights(curve(points))
    expect(steps).toHaveLength(values.length - 1)
    steps.forEach((step, index) => {
      const [low, high] = [values[index], values[index + 1]].sort((a, b) => a - b)
      for (const y of step) {
        expect(y).toBeGreaterThanOrEqual(low - 1e-9)
        expect(y).toBeLessThanOrEqual(high + 1e-9)
      }
      expect(step.at(-1)).toBe(values[index + 1])
    })
  })

  test('two on one day are joined straight', () => {
    expect(curve([{ x: 1, y: 2 }, { x: 1, y: 5 }])).toBe('M1 2 L1 5')
  })

  test('one is only a place, and none is nothing', () => {
    expect(curve([{ x: 1, y: 2 }])).toBe('M1 2')
    expect(curve([])).toBe('')
  })
})
