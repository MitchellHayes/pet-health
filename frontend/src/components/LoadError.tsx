import { useState } from 'react'

import { SessionExpiredError } from '../api'
import { focusHeading } from './Heading'

/** Why a screen couldn't load, with a way to try again. Pass it what `useLoad` gave. */
export function LoadError({ error, reload }: { error: Error; reload(): Promise<unknown> }) {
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
    </div>
  )
}
