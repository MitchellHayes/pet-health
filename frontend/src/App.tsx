import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router'

import { Heading } from './components/Heading'
import { Layout } from './components/Layout'
import { LoadError } from './components/LoadError'
import { MessageProvider } from './components/Message'
import { EditDog, EditItem, Settings } from './screens/Settings'
import { Setup } from './screens/Setup'
import { SessionProvider } from './session'
import type { Dog, Today } from './types'
import { useLoad } from './useLoad'

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <MessageProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="setup" element={<Setup />} />
              <Route element={<NeedsDog />}>
                <Route index element={<TodayPlaceholder />} />
                <Route path="add" element={<Heading title="Add a record" />} />
                <Route path="dogs" element={<Heading title="Dogs" />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/dogs/:id" element={<EditDog />} />
                <Route path="settings/items/:id" element={<EditItem />} />
              </Route>
            </Route>
          </Routes>
        </MessageProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}

/** With no dogs there is nothing to show, so every screen leads to setup. */
function NeedsDog() {
  const { data, error } = useLoad<Dog[]>('/dogs')
  if (data?.length === 0) return <Navigate to="/setup" replace />
  // After a failure the screen is shown anyway, and says what is wrong itself.
  return data || error ? <Outlet /> : null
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
