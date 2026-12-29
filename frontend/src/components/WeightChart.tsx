import { longDay, shortDay } from '../dates'
import type { Weight } from '../types'
import { curve, scale, summary } from '../weights'

/** Where the top and bottom of the scale are, in percent from the top. */
const TOP = 6
const BOTTOM = 94
/** With more weights than this, a dot for each would run into the next. */
const MOST_DOTS = 12

const down = (y: number) => BOTTOM - y * (BOTTOM - TOP)

/**
 * The weights as a line in the dog's color. The labels are not in the drawing, so that they follow
 * the reader's text size. The line is stretched to fit, and the rest is placed in percent to keep
 * its shape.
 */
export function WeightChart({ name, weights }: { name: string; weights: Weight[] }) {
  const points = scale(weights).points.map(({ x, y }) => ({ x: x * 100, y: down(y) }))
  const last = points.at(-1)
  if (!last) return null

  const [first] = points
  // Oldest first, and in the order they were added when two are from one day.
  const ordered = [...weights].sort((a, b) => a.weighed_on.localeCompare(b.weighed_on) || a.id - b.id)
  const days = ordered.map((each) => each.weighed_on)
  const ends = [...new Set([days[0], days[days.length - 1]])]
  const isOneYear = new Set(ends.map((day) => day.slice(0, 4))).size === 1
  // On the side of the first dot that the line doesn't take.
  const isAbove = points.length > 1 && points[1].y >= first.y

  return (
    <div role="img" aria-label={summary(name, weights)} className="chart" data-dog={name}>
      <div className={isAbove ? 'chart-plot label-above' : 'chart-plot'}>
        <div className="chart-lines">
          <svg width="100%" height="100%" aria-hidden="true">
            {points.length > 1 && (
              <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
                <path className="chart-line" d={curve(points)} />
              </svg>
            )}
            {points.length <= MOST_DOTS &&
              points
                .slice(0, -1)
                .map(({ x, y }, index) => (
                  <circle key={index} className="chart-small-dot" cx={`${x}%`} cy={`${y}%`} r="3" />
                ))}
            <circle className="chart-dot" cx={`${last.x}%`} cy={`${last.y}%`} r="6" />
          </svg>
          {ends.length > 1 && (
            <span className="chart-first" style={{ top: `${first.y}%` }}>
              {ordered[0].weight_lb}
            </span>
          )}
        </div>
      </div>
      <div className="chart-days">
        {ends.map((day) => (
          <span key={day}>{isOneYear ? shortDay(day) : longDay(day)}</span>
        ))}
      </div>
    </div>
  )
}
