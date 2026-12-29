import type { ReactNode } from 'react'

/** A card of fields, one row each. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className="form-rows">{children}</div>
}
