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

/** The way on from a record or dog that has been deleted. */
export function SeeDogs() {
  return (
    <Link to="/dogs" className="button">
      See the dogs
    </Link>
  )
}
