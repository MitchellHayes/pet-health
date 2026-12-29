import { WeightChart } from '../../components/WeightChart'
import { longDay } from '../../dates'
import type { Weight } from '../../types'
import { change } from '../../weights'
import { Row } from './Row'

export function WeightCard({ name, weights }: { name: string; weights: Weight[] }) {
  const latest = weights[0]
  return (
    <section className="card weight-card" aria-labelledby="weight">
      <div className="weight-now">
        <div>
          <h2 id="weight">Weight</h2>
          {latest && (
            <p className="weight-latest">
              {latest.weight_lb} <span>lb</span>
            </p>
          )}
        </div>
        <p className="weight-change">{change(weights)}</p>
      </div>
      {!latest && <p className="muted">No weights yet</p>}
      <WeightChart name={name} weights={weights} />
      {latest && (
        <details>
          <summary>All weights</summary>
          <ul className="rows">
            {weights.map((weight) => (
              <Row key={weight.id} to={`/weights/${weight.id}`} title={`${weight.weight_lb} lb`}>
                {longDay(weight.weighed_on)}
              </Row>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
