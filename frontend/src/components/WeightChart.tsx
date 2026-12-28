import { longDay, shortDay } from '../dates'
import type { Weight } from '../types'
import { scale, summary } from '../weights'

/** Where the highest and lowest ticks are, in percent from the top. */
const TOP = 13
const BOTTOM = 84

const down = (y: number) => BOTTOM - y * (BOTTOM - TOP)

/**
 * The weights as a line. The labels are not in the drawing, so that they follow the reader's
 * text size. The line is stretched to fit, and the rest is placed in percent to keep its shape.
 */
export function WeightChart({ name, weights }: { name: string; weights: Weight[] }) {
  const { ticks, points } = scale(weights)
  const last = points.at(-1)
  if (!last) return null

  const line = points.map(({ x, y }) => `${x * 100} ${down(y)}`).join(' L')
  const days = weights.map((each) => each.weighed_on).sort()
  const ends = [...new Set([days[0], days[days.length - 1]])]
  const isOneYear = new Set(ends.map((day) => day.slice(0, 4))).size === 1

  return (
    <div role="img" aria-label={summary(name, weights)} className="chart">
      <div className="chart-plot">
        <svg width="100%" height="100%" aria-hidden="true">
          {ticks.map((tick, index) => {
            const y = `${down(index / 2)}%`
            return <line key={tick} className="chart-grid" x1="0" x2="100%" y1={y} y2={y} />
          })}
          {points.length > 1 && (
            <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
              <path className="chart-area" d={`M${line} V100 H0Z`} />
              <path className="chart-line" d={`M${line}`} />
            </svg>
          )}
          <circle className="chart-dot" cx={`${last.x * 100}%`} cy={`${down(last.y)}%`} r="6.5" />
        </svg>
      </div>
      <div className="chart-ticks">
        {ticks.map((tick, index) => (
          <span key={tick} style={{ top: `${down(index / 2)}%` }}>
            {tick}
          </span>
        ))}
      </div>
      <div className="chart-days">
        {ends.map((day) => (
          <span key={day}>{isOneYear ? shortDay(day) : longDay(day)}</span>
        ))}
      </div>
    </div>
  )
}
