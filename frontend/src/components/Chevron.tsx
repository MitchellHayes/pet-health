/** Says that a row leads somewhere. */
export function Chevron() {
  return (
    <svg className="row-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3 L11 8 L6 13" />
    </svg>
  )
}

/** Says that something opens in its place. It turns over while that is open. */
export function ChevronDown() {
  return (
    <svg className="row-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 6 L8 11 L13 6" />
    </svg>
  )
}
