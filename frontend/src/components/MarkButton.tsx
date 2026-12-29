import type { Entry } from '../types'
import { entryKey, type Marking, whom } from '../useMarkGiven'

/** Logs it in one tap. Only for an entry that `canMark` says yes to. */
export function MarkButton({
  entry,
  dogs,
  marking: { busy, online, give },
  className,
}: {
  entry: Entry
  dogs: number
  marking: Marking
  className: string
}) {
  return (
    // `aria-disabled`, because a disabled button would lose focus.
    <button
      type="button"
      className={className}
      aria-disabled={busy !== null || !online}
      onClick={(event) => void give(entry, dogs, event)}
    >
      {busy === entryKey(entry) ? 'Saving…' : 'Mark given'}
      <span className="visually-hidden">
        {' '}
        {entry.name} for {whom(entry, dogs)}
      </span>
    </button>
  )
}
