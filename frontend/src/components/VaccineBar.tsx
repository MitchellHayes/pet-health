import type { Standing } from '../types'

/** With more than this, the parts would be too short to count. */
const MOST = 8

/**
 * A dog's vaccines, one part for each: current, overdue, or with no record or date. It is
 * decoration, so the link or heading around it says the numbers.
 */
export function VaccineBar({ vaccines }: { vaccines: Standing[] }) {
  if (vaccines.length === 0) return null
  if (vaccines.length <= MOST) {
    return (
      <span className="vaccine-bar" aria-hidden="true">
        {vaccines.map((standing, index) => (
          <span key={index} className={standing} />
        ))}
      </span>
    )
  }
  return (
    <span className="vaccine-bar joined" aria-hidden="true">
      {[...new Set(vaccines)].map((standing) => (
        <span
          key={standing}
          className={standing}
          style={{ flexGrow: vaccines.filter((each) => each === standing).length }}
        />
      ))}
    </span>
  )
}
