/** Renders into jsdom for tests of what the screens share. Whole screens are tested in e2e/. */
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'

import { MessageProvider } from './components/Message'
import { SessionProvider } from './session'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

export async function render(children: ReactNode): Promise<() => Promise<void>> {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  await act(async () =>
    root.render(
      <BrowserRouter>
        <SessionProvider>
          <MessageProvider>{children}</MessageProvider>
        </SessionProvider>
      </BrowserRouter>,
    ),
  )
  return async () => {
    await act(async () => root.unmount())
    container.remove()
  }
}
