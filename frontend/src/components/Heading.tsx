import { type ReactNode, useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** Puts focus on the screen's heading, for when what had it is about to go away. */
export function focusHeading(): void {
  document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
}

/**
 * A screen's `<h1>`. It also sets the page's title, and takes focus when the screen opens, so
 * that a screen reader says where it is. `title` is the heading too, unless there are children.
 */
export function Heading({ title, children = title }: { title: string; children?: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const { key, pathname } = useLocation()
  // The browser starts at the top on a page load, and restores the position on Back.
  const isFirst = key === 'default'
  const isBack = useNavigationType() === 'POP'

  useEffect(() => {
    document.title = `${title} · Pet health`
  }, [title])

  useEffect(() => {
    if (isFirst) return
    if (!isBack) window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
    // Only a new path is a new screen: the search part changes while one is in use.
  }, [pathname])

  return (
    <h1 ref={heading} tabIndex={-1}>
      {children}
    </h1>
  )
}
