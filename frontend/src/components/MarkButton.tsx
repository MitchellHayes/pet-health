import type { Entry } from '../types'
import { type Counted, entryKey, type Marking, whom } from '../useMarkGiven'

/** Logs it in one tap. Only for an entry that `canMark` says yes to. */
export function MarkButton({
  entry,
  pets,
  marking: { busy, online, give },
  className,
}: {
  entry: Entry
  pets: Counted[]
  marking: Marking
  className: string
}) {
  return (
    // `aria-disabled`, because a disabled button would lose focus.
    <button
      type="button"
      className={className}
      aria-disabled={busy !== null || !online}
      onClick={(event) => void give(entry, pets, event)}
    >
      {busy === entryKey(entry) ? 'Saving…' : 'Mark given'}
      <span className="visually-hidden">
        {' '}
        {entry.name} for {whom(entry, pets)}
      </span>
    </button>
  )
}
