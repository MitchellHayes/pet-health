import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router'

import { Layout } from './components/Layout'
import { MessageProvider } from './components/Message'
import { Add } from './screens/Add'
import { Document } from './screens/Document'
import { Dog as DogProfile, FirstDog } from './screens/Dog'
import { EditEvent, EditVisit, EditWeight } from './screens/Edit'
import { LogPage } from './screens/LogPage'
import { NotFound } from './screens/Missing'
import { DogProof, FirstProof } from './screens/Proof'
import { EditDog, EditItem, Settings } from './screens/Settings'
import { Setup } from './screens/Setup'
import { Today } from './screens/Today'
import { SessionProvider } from './session'
import type { Dog } from './types'
import { useLoad } from './useLoad'

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <MessageProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route path="setup" element={<Setup />} />
              <Route path="proof" element={<FirstProof />} />
              <Route path="proof/:dogId" element={<DogProof />} />
              <Route element={<NeedsDog />}>
                <Route index element={<Today />} />
                <Route path="add" element={<Add />} />
                <Route path="dogs" element={<FirstDog />} />
                <Route path="dogs/:id" element={<DogProfile />} />
                <Route path="events/:id" element={<EditEvent />} />
                <Route path="visits/:id" element={<EditVisit />} />
                <Route path="documents/:id" element={<Document />} />
                <Route path="documents/:id/log" element={<LogPage />} />
                <Route path="weights/:id" element={<EditWeight />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/dogs/:id" element={<EditDog />} />
                <Route path="settings/items/:id" element={<EditItem />} />
              </Route>
              <Route path="*" element={<NotFound />} />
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
