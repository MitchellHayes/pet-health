import type { ReactNode } from 'react'

/**
 * A dog's shots as a ring around its picture: the share that are up to date. It is decoration,
 * so the link or heading around it says the numbers.
 */
export function Ring({ ok, total, children }: { ok: number; total: number; children: ReactNode }) {
  return (
    <svg className="ring" width="124" height="124" viewBox="0 0 124 124" aria-hidden="true">
      <circle className="ring-track" cx="62" cy="62" r="55" />
      {/* With nothing to show, the rounded end of an empty arc would still draw a dot. */}
      {ok > 0 && (
        <circle
          className="ring-arc"
          cx="62"
          cy="62"
          r="55"
          pathLength="100"
          strokeDasharray={`${(ok / total) * 100} 100`}
          transform="rotate(-90 62 62)"
        />
      )}
      {/* Where the mockup draws the dog, inside the circle. */}
      <g transform="translate(22.44 20.44)">{children}</g>
    </svg>
  )
}
