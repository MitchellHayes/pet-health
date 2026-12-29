import { Link } from 'react-router'

import { Heading } from '../components/Heading'

export function NotFound() {
  return (
    <>
      <Heading title="Page not found" />
      <Link to="/" className="button">
        Go to Today
      </Link>
    </>
  )
}

/** The way on from a record or pet that has been deleted. */
export function SeePets() {
  return (
    <Link to="/pets" className="button">
      See the pets
    </Link>
  )
}
