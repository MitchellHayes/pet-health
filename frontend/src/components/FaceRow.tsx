import { type FocusEvent, type ReactNode, useLayoutEffect, useRef } from 'react'

import type { Pet } from '../types'
import { PetFace } from './PetFace'

export type Faced = Pick<Pet, 'id' | 'name' | 'species' | 'color'>

/** A face on its disc with the name below, for a link or button around it. */
export function Face({ pet }: { pet: Faced }) {
  return (
    <>
      <span className="disc" data-color={pet.color}>
        <PetFace pet={pet} size={44} />
      </span>
      <span className="face-name">{pet.name}</span>
    </>
  )
}

/** For three pets or more: a row of them, which scrolls sideways to the chosen one. */
export function FaceRow({ chosen, children }: { chosen?: number; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null)

  function center(element: HTMLElement) {
    row.current!.scrollLeft =
      element.offsetLeft - (row.current!.clientWidth - element.offsetWidth) / 2
  }

  /** Browsers don't always bring what Tab reaches into view. A tap must not move what is under it. */
  function show({ target }: FocusEvent<HTMLElement>) {
    if (target.matches(':focus-visible')) center(target)
  }

  // Before it is drawn, so that nobody sees it move.
  useLayoutEffect(() => {
    const element = row.current!.querySelector<HTMLElement>(
      ':is([aria-current], [aria-pressed="true"])',
    )
    if (element) center(element)
  }, [chosen])

  return (
    <div ref={row} className="face-row" onFocus={show}>
      {children}
    </div>
  )
}
