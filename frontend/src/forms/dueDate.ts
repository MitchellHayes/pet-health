import { useEffect, useRef } from 'react'
import { type LinkProps, useLocation } from 'react-router'

/**
 * Where an item's missing due date is filled in: on its latest event, or on the item if it was
 * never given. Logging it again would record something that never happened.
 */
export function dueDateLink(itemId: number, eventId: number | null): Pick<LinkProps, 'to' | 'state'> {
  return {
    to: eventId === null ? `/settings/items/${itemId}` : `/events/${eventId}`,
    state: { focusDueDate: true },
  }
}

/** For the Next due field: takes focus, and so comes into view, when `dueDateLink` led here. */
export function useDueDateFocus() {
  const field = useRef<HTMLInputElement>(null)
  const { state } = useLocation()
  useEffect(() => {
    if (state?.focusDueDate) field.current?.focus()
  }, [])
  return field
}
