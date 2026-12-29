import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router'

import { apiFetch } from './api'
import { Layout } from './components/Layout'
import { MessageProvider } from './components/Message'
import { Add } from './screens/Add'
import { Document } from './screens/Document'
import { Dog as DogProfile, FirstDog } from './screens/Dog'
import { EditEvent, EditVisit, EditWeight } from './screens/Edit'
import { History } from './screens/History'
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
                <Route path="dogs/:id/history" element={<History />} />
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

/**
 * With no dogs there is nothing to show, so every screen leads to setup. If there are some in the
 * archive it leads to Settings, which can restore them.
 */
function NeedsDog() {
  const { pathname } = useLocation()
  const { data, error } = useLoad<Dog[]>('/dogs')
  const isEmpty = data?.length === 0
  const hasArchived = useHasArchived(isEmpty ? data : undefined)
  const inSettings = pathname.startsWith('/settings')
  if (isEmpty) {
    if (hasArchived === false) return <Navigate to="/setup" replace />
    if (hasArchived && !inSettings) return <Navigate to="/settings" replace />
    // Settings stays while this loads, or archiving the last dog would take its screen away.
    if (hasArchived === undefined && !inSettings) return null
  }
  // After a failure the screen is shown anyway, and says what is wrong itself.
  return data || error ? <Outlet /> : null
}

/**
 * Whether there are dogs in the archive, asked each time `/dogs` has answered with none. Only
 * then, and not with `useLoad`: reloading both at once after a dog is restored could show for a
 * moment that there is none in either. Null if it can't be read.
 */
function useHasArchived(none: Dog[] | undefined): boolean | null | undefined {
  const [found, setFound] = useState<boolean | null>()
  useEffect(() => {
    if (!none) return setFound(undefined)
    let isCurrent = true
    apiFetch<Dog[]>('/dogs?archived=true').then(
      (dogs) => isCurrent && setFound(dogs.length > 0),
      () => isCurrent && setFound(null),
    )
    return () => {
      isCurrent = false
    }
  }, [none])
  return found
}
