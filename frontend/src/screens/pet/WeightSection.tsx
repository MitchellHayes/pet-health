import { Link } from 'react-router'

import { ChevronDown } from '../../components/Chevron'
import { WeightChart } from '../../components/WeightChart'
import { longDay, nearDay } from '../../dates'
import { openedFrom } from '../../forms/openedFrom'
import type { Weight } from '../../types'
import { change } from '../../weights'

export function WeightSection({
  petId,
  name,
  color,
  weights,
  today,
}: {
  petId: number
  name: string
  color: string
  weights: Weight[]
  today: string
}) {
  const latest = weights[0]
  return (
    <section aria-labelledby="weight">
      <div className="weight-now">
        <div>
          <h2 id="weight">Weight</h2>
          {latest && (
            <p className="weight-latest">
              {latest.weight_lb} <span>lb</span>
            </p>
          )}
        </div>
        <p className="weight-change">{change(weights) || (latest && nearDay(latest.weighed_on, today))}</p>
      </div>
      {!latest && (
        <div className="no-weights">
          <p className="muted">No weights yet</p>
          <Link
            to={`/add?type=weight&pet=${petId}`}
            state={openedFrom(petId)}
            className="button secondary"
          >
            Add weight
          </Link>
        </div>
      )}
      {/* A line needs two days. Until then the date above says it all. */}
      {new Set(weights.map((each) => each.weighed_on)).size > 1 && (
        <WeightChart name={name} color={color} weights={weights} />
      )}
      {latest && (
        <details className="all-weights">
          <summary>
            All weights
            <ChevronDown />
          </summary>
          <ul className="rows">
            {weights.map((weight) => (
              <li key={weight.id}>
                <Link to={`/weights/${weight.id}`} className="row-link">
                  <strong>{weight.weight_lb} lb</strong>
                  <span className="muted">{longDay(weight.weighed_on)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
