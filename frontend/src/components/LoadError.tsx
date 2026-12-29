import { useState } from 'react'
import { Link } from 'react-router'

import { SessionExpiredError, UnreachableError } from '../api'
import { focusHeading } from './Heading'

/**
 * Why a screen couldn't load, with a way to try again. Pass it what `useLoad` gave. With
 * `offersProof` it leads to what works without a connection. Not in a form, which would be lost.
 */
export function LoadError({
  error,
  reload,
  offersProof = false,
}: {
  error: Error
  reload(): Promise<unknown>
  offersProof?: boolean
}) {
  const [trying, setTrying] = useState(false)

  // The notice at the top already says this, and trying again wouldn't help.
  if (error instanceof SessionExpiredError) return null

  async function tryAgain() {
    if (trying) return
    // Changing the text and back also makes a screen reader say it again if this fails.
    setTrying(true)
    const data = await reload()
    if (data !== undefined) focusHeading()
    setTrying(false)
  }

  return (
    <div className="card">
      <p role="alert">{trying ? 'Trying again…' : error.message}</p>
      <button type="button" className="button" onClick={tryAgain}>
        Try again
      </button>
      {offersProof && error instanceof UnreachableError && (
        <>
          <p>This screen needs a connection. Vaccine proof works without one.</p>
          <Link to="/proof" className="button secondary">
            Open vaccine proof
          </Link>
        </>
      )}
    </div>
  )
}
