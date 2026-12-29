import { daysBetween, longDay, nearDay, shortDay } from './dates'
import type { Weight } from './types'

/** Oldest first, and in the order they were added when two are from one day. */
function inOrder(weights: Weight[]): Weight[] {
  return [...weights].sort((a, b) => daysBetween(b.weighed_on, a.weighed_on) || a.id - b.id)
}

/** The latest weight, for under the field for a new one: `Last time: 18.4 lb on Dec 19`. */
export function lastTime(weights: Weight[], today: string): string {
  const latest = inOrder(weights).at(-1)
  if (!latest) return 'No weights yet'
  return `Last time: ${latest.weight_lb} lb on ${nearDay(latest.weighed_on, today)}`
}

/**
 * How the latest weight compares with the last one from an earlier day: `Up 0.4 lb since Nov 28`.
 * Empty if there is none.
 */
export function change(weights: Weight[]): string {
  const ordered = inOrder(weights)
  const latest = ordered.at(-1)
  const before = ordered.findLast((each) => each.weighed_on !== latest?.weighed_on)
  if (!latest || !before) return ''
  const isSameYear = before.weighed_on.slice(0, 4) === latest.weighed_on.slice(0, 4)
  const day = isSameYear ? shortDay(before.weighed_on) : longDay(before.weighed_on)
  // Subtracting leaves tails such as 0.40000000000000213.
  const difference = Number((latest.weight_lb - before.weight_lb).toFixed(6))
  if (difference === 0) return `Same as ${day}`
  return `${difference > 0 ? 'Up' : 'Down'} ${Math.abs(difference)} lb since ${day}`
}

/** What the chart shows, in words. */
export function summary(name: string, weights: Weight[]): string {
  if (weights.length === 0) return 'No weights yet'
  const ordered = inOrder(weights)
  const first = ordered[0]
  const last = ordered[ordered.length - 1]
  const [from, to] = [longDay(first.weighed_on), longDay(last.weighed_on)]
  const isOneDay = first.weighed_on === last.weighed_on
  const values = weights.map((each) => each.weight_lb)
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const isWithin = [low, high].every((each) => each === first.weight_lb || each === last.weight_lb)
  const range = isWithin ? '' : ` In between it ranged from ${low} to ${high} pounds.`

  if (first.weight_lb === last.weight_lb) {
    return `${name} weighed ${last.weight_lb} pounds on ${from}${isOneDay ? '' : ` and again on ${to}`}.${range}`
  }
  const way = last.weight_lb > first.weight_lb ? 'rose' : 'fell'
  const start = `${first.weight_lb} pounds${isOneDay ? '' : ` on ${from}`}`
  return `${name}'s weight ${way} from ${start} to ${last.weight_lb} pounds on ${to}.${range}`
}

/** What one step between ticks can be. Under a pound, small changes would look like big ones. */
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200]

/**
 * Three round ticks around all the values, and where each weight goes, oldest first. `x` is by
 * date, from the first day at 0 to the last at 1. `y` is 0 at the lowest tick and 1 at the highest.
 */
export function scale(weights: Weight[]): { ticks: number[]; points: { x: number; y: number }[] } {
  if (weights.length === 0) return { ticks: [], points: [] }
  const ordered = inOrder(weights)
  const values = weights.map((each) => each.weight_lb)
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const bottom = (step: number) => Math.floor(low / step) * step
  const step = STEPS.find((each) => bottom(each) + 2 * each >= high) ?? STEPS[STEPS.length - 1]
  const base = bottom(step)

  const firstDay = ordered[0].weighed_on
  const days = daysBetween(firstDay, ordered[ordered.length - 1].weighed_on)
  return {
    ticks: [base, base + step, base + 2 * step],
    points: ordered.map(({ weighed_on, weight_lb }) => ({
      x: days === 0 ? 1 : daysBetween(firstDay, weighed_on) / days,
      y: (weight_lb - base) / (2 * step),
    })),
  }
}

type Point = { x: number; y: number }

/**
 * The path of a smooth line through the points, which are in order of `x`. Between two of them it
 * never goes above the higher or below the lower one, so it shows no weight the pet never had.
 */
export function curve(points: Point[]): string {
  if (points.length === 0) return ''
  const steps = points.slice(1).map((to, index) => {
    const from = points[index]
    const dx = to.x - from.x
    // Two on one day are joined by a straight line up or down.
    return { from, to, dx, slope: dx === 0 ? 0 : (to.y - from.y) / dx }
  })
  // How steep the line is at each point. Level at a peak or a dip, and nowhere more than three
  // times as steep as the step on either side, which is what keeps it between the two.
  const steep = points.map((_, index) => {
    const before = steps[index - 1]?.slope ?? steps[index]?.slope ?? 0
    const after = steps[index]?.slope ?? before
    if (before * after <= 0) return 0
    const least = 3 * Math.min(Math.abs(before), Math.abs(after))
    return Math.sign(before) * Math.min(Math.abs(before + after) / 2, least)
  })
  const path = steps.map(({ from, to, dx }, index) =>
    dx === 0
      ? `L${to.x} ${to.y}`
      : `C${from.x + dx / 3} ${from.y + (steep[index] * dx) / 3} ` +
        `${to.x - dx / 3} ${to.y - (steep[index + 1] * dx) / 3} ${to.x} ${to.y}`,
  )
  return [`M${points[0].x} ${points[0].y}`, ...path].join(' ')
}
