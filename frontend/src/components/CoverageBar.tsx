import type { Coverage, Scale } from '../coverage'

/** How long a vaccine counts, on a line of time. It is decoration: the words beside it say it. */
export function CoverageBar({ bar, today }: { bar: Coverage; today: number }) {
  return (
    <span className="coverage" aria-hidden="true">
      {/* First, so that it is behind the rest and cuts nothing in two. */}
      <span className="coverage-today" style={{ left: `${today}%` }} />
      {bar.shape === 'bar' && (
        <span
          className={bar.isLate ? 'coverage-bar late' : 'coverage-bar'}
          style={{ left: `${bar.from}%`, width: `${bar.to - bar.from}%` }}
        />
      )}
      {(bar.shape === 'given' || bar.shape === 'due') && (
        <span className={`coverage-dot ${bar.shape}`} style={{ left: `${bar.at}%` }} />
      )}
    </span>
  )
}

/** What the bars above it run along. */
export function CoverageMonths({ scale: { first, last, today } }: { scale: Scale }) {
  return (
    <p className="coverage-months" aria-hidden="true">
      <span>{first}</span>
      <strong style={{ left: `clamp(1.25rem, ${today}%, 100% - 1.25rem)` }}>Today</strong>
      <span>{last}</span>
    </p>
  )
}
