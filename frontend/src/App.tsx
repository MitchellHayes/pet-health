import { BrowserRouter, Route, Routes } from 'react-router'

import { Heading } from './components/Heading'
import { Layout } from './components/Layout'
import { LoadError } from './components/LoadError'
import { MessageProvider } from './components/Message'
import { SessionProvider } from './session'
import type { Today } from './types'
import { useLoad } from './useLoad'

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <MessageProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<TodayPlaceholder />} />
              <Route path="add" element={<Heading title="Add a record" />} />
              <Route path="dogs" element={<Heading title="Dogs" />} />
            </Route>
          </Routes>
        </MessageProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}

/** Stands in until the Today screen is built. */
function TodayPlaceholder() {
  const { data, error, reload } = useLoad<Today>('/today')
  return (
    <>
      <Heading title="Today">{data?.headline}</Heading>
      {error && <LoadError error={error} reload={reload} />}
    </>
  )
}
