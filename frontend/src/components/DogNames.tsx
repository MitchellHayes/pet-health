import { Link } from 'react-router'

import type { Dog } from '../types'
import { Heading } from './Heading'

type Named = Pick<Dog, 'id' | 'name'>

/** A dog's name as the heading, among links to the others. They keep their order on every page. */
export function DogNames({
  dogs,
  shown,
  fallback,
  path,
  suffix = '',
  replace,
}: {
  dogs: Named[]
  shown?: Named
  /** The heading while there is no dog. */
  fallback: string
  /** Where a dog's name leads. */
  path(id: number): string
  /** What the screen shows of the dog, for the page's title and for screen readers. */
  suffix?: string
  replace?: boolean
}) {
  // The key is always the same, so that the heading isn't rebuilt when the dogs arrive or change.
  const heading = (
    <Heading key="heading" title={shown ? shown.name + suffix : fallback}>
      {shown?.name ?? fallback}
      {shown && suffix && <span className="visually-hidden">{suffix}</span>}
    </Heading>
  )
  // A copy from the phone can be older than the dog.
  const all = shown && !dogs.some((each) => each.id === shown.id) ? [shown, ...dogs] : dogs
  const isChoice = shown !== undefined && all.length > 1
  return (
    <div
      className="dog-names"
      role={isChoice ? 'navigation' : undefined}
      aria-label={isChoice ? 'Choose a dog' : undefined}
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
