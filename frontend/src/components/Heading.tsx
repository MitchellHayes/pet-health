import { type ReactNode, useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** Puts focus on the screen's heading, for when what had it is about to go away. */
export function focusHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
}

/** The last path a heading was shown for. The browser itself looks after the first one. */
let shownPath = window.location.pathname

/**
 * A screen's `<h1>`. It also sets the page's title, and takes focus when the screen opens, so
 * that a screen reader says where it is. `title` is the heading too, unless there are children.
 */
export function Heading({ title, children = title }: { title: string; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { pathname } = useLocation()
  // The browser restores the scroll position on Back.
  const isBack = useNavigationType() === 'POP'

  useEffect(() => {
    document.title = `${title} · Pet health`
  }, [title])

  useEffect(() => {
    // Only a new path is a new screen: the search part changes while one is in use.
    if (pathname === shownPath) return
    shownPath = pathname
    if (!isBack) window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  )
}
