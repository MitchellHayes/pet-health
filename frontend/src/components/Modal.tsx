import { type ReactNode, useId, useLayoutEffect, useRef } from 'react'

/**
 * A dialog that is open for as long as it is rendered. Closing it puts focus back where it was.
 * Escape cancels.
 */
export function Modal({
  title,
  text,
  className = '',
  onCancel,
  children,
}: {
  title: string
  text?: string
  className?: string
  onCancel(): void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()

  // A layout effect, so that it closes while still in the page. That is what returns focus.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    // The safest choice comes last, and is still the one that Enter picks. Without scrolling, so
    // that a question taller than the screen starts at its title.
    element.querySelector<HTMLElement>('[data-first-focus]')?.focus({ preventScroll: true })
    element.scrollTop = 0
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={`card ${className}`.trim()}
      aria-labelledby={`${id}-title`}
      aria-describedby={text && `${id}-text`}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      {text && <p id={`${id}-text`}>{text}</p>}
      {children}
    </dialog>
  )
}
