import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigationType } from 'react-router'

import { focusHeading } from './Heading'

type Action = { label: string; run(): void }
type Shown = { id: number; text: string; action?: Action }

type Message = {
  /**
   * Shows a message until it is dismissed, replaced, its action is chosen or the screen changes.
   * Called together with a navigation, before or after it, the message stays for the new screen.
   */
  show(text: string, action?: Action): void
  clear(): void
}

const MessageContext = createContext<Message | null>(null)
const ShownContext = createContext<Shown | null>(null)

export function useMessage(): Message {
  const message = useContext(MessageContext)
  if (message === null) throw new Error('useMessage needs a MessageProvider')
  return message
}

export function MessageProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null)
  const lastId = useRef(0)
  // The screen the message is for.
  const screen = useRef('')
  const { pathname } = useLocation()
  const isReplaced = useNavigationType() === 'REPLACE'

  const message = useMemo<Message>(
    () => ({
      show(text, action) {
        // Read from the browser, because the router renders a navigation some time after it.
        const noteScreen = () => {
          screen.current = window.location.pathname
        }
        noteScreen()
        // Again once the caller is done, in case it navigates right after this.
        queueMicrotask(noteScreen)
        setShown({ id: ++lastId.current, text, action })
      },
      clear: () => setShown(null),
    }),
    [],
  )

  useEffect(() => {
    if (pathname === screen.current) return
    // `/dogs` only leads on to a dog, so a message that came up there is still news.
    if (screen.current === '/dogs' && isReplaced) screen.current = pathname
    else setShown(null)
  }, [pathname])

  return (
    <MessageContext value={message}>
      <ShownContext value={shown}>{children}</ShownContext>
    </MessageContext>
  )
}

/** Where messages appear. It has to stay in the page, or screen readers miss the first one. */
export function MessageRegion() {
  const shown = useContext(ShownContext)
  const { clear } = useMessage()

  function close(action?: Action) {
    // The button that was pressed goes away, and focus would be lost with it.
    focusHeading()
    clear()
    action?.run()
  }

  return (
    <div className="message">
      {/* A long one scrolls, which takes focus to do from a keyboard. */}
      <p role="status" tabIndex={shown ? 0 : undefined}>
        {/* A new element each time, so that the same words twice are said twice. */}
        {shown && <span key={shown.id}>{shown.text}</span>}
      </p>
      {shown?.action && (
        <button type="button" className="button undo" onClick={() => close(shown.action)}>
          {shown.action.label}
        </button>
      )}
      {shown && (
        <button type="button" className="button dismiss" aria-label="Dismiss" onClick={() => close()}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 2 L14 14 M14 2 L2 14" />
          </svg>
        </button>
      )}
    </div>
  )
}
