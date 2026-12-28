import { useEffect, useState } from 'react'

import { apiFetch } from './api'

export default function App() {
  const [status, setStatus] = useState('')

  useEffect(() => {
    apiFetch<{ email: string }>('/me').then(
      ({ email }) => setStatus(`Signed in as ${email}`),
      (error: Error) => setStatus(error.message),
    )
  }, [])

  return (
    <main>
      <h1>Pet health</h1>
      <p>{status}</p>
    </main>
  )
}
