import { Link } from 'react-router'

import { isMany } from '../pets'
import { Face, type Faced, FaceRow } from './FaceRow'
import { Heading } from './Heading'

/**
 * A pet's name as the heading, and the way to the others. With two pets the names are side by side,
 * and with more there is a row of faces above. They keep their order on every page.
 */
export function PetNames({
  pets,
  shown,
  fallback,
  path,
  suffix = '',
  replace,
}: {
  pets: Faced[]
  shown?: Faced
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
  const isChoice = shown !== undefined && pets.length > 1
  const hasRow = isChoice && isMany(pets)
  return (
    <div
      className="pet-names"
      role={isChoice && !hasRow ? 'navigation' : undefined}
      aria-label={isChoice && !hasRow ? 'Choose a pet' : undefined}
    >
      {hasRow
        ? [
            <nav key="row" aria-label="Choose a pet">
              <FaceRow chosen={shown.id}>
                {pets.map((each) => (
                  <Link
                    key={each.id}
                    to={path(each.id)}
                    replace={replace}
                    aria-current={each.id === shown.id ? 'page' : undefined}
                  >
                    <Face pet={each} />
                  </Link>
                ))}
              </FaceRow>
            </nav>,
            heading,
          ]
        : isChoice
          ? pets.map((each) =>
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

/** The pets there are, with the one that is shown: a copy from the phone can be older than it. */
export function withShown<P extends { id: number }>(pets: P[], shown?: P): P[] {
  return shown && !pets.some((each) => each.id === shown.id) ? [shown, ...pets] : pets
}
