import { Link } from 'react-router'

import type { Pet } from '../types'
import { Heading } from './Heading'

type Named = Pick<Pet, 'id' | 'name'>

/** A pet's name as the heading, among links to the others. They keep their order on every page. */
export function PetNames({
  pets,
  shown,
  fallback,
  path,
  suffix = '',
  replace,
}: {
  pets: Named[]
  shown?: Named
  /** The heading while there is no pet. */
  fallback: string
  /** Where a pet's name leads. */
  path(id: number): string
  /** What the screen shows of the pet, for the page's title and for screen readers. */
  suffix?: string
  replace?: boolean
}) {
  // The key is always the same, so that the heading isn't rebuilt when the pets arrive or change.
  const heading = (
    <Heading key="heading" title={shown ? shown.name + suffix : fallback}>
      {shown?.name ?? fallback}
      {shown && suffix && <span className="visually-hidden">{suffix}</span>}
    </Heading>
  )
  // A copy from the phone can be older than the pet.
  const all = shown && !pets.some((each) => each.id === shown.id) ? [shown, ...pets] : pets
  const isChoice = shown !== undefined && all.length > 1
  return (
    <div
      className="pet-names"
      role={isChoice ? 'navigation' : undefined}
      aria-label={isChoice ? 'Choose a pet' : undefined}
    >
      {isChoice
        ? all.map((each) =>
            each.id === shown.id ? (
              heading
            ) : (
              <Link key={each.id} to={path(each.id)} replace={replace} aria-label={`Switch to ${each.name}`}>
                {each.name}
              </Link>
            ),
          )
        : [heading]}
    </div>
  )
}
