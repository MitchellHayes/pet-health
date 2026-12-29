import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router'

import { apiFetch } from './api'
import { Layout } from './components/Layout'
import { MessageProvider } from './components/Message'
import { Add } from './screens/Add'
import { Document } from './screens/Document'
import { Pet as PetProfile, FirstPet } from './screens/Pet'
import { EditEvent, EditVisit, EditWeight } from './screens/Edit'
import { History } from './screens/History'
import { LogPage } from './screens/LogPage'
import { NotFound } from './screens/Missing'
import { PetProof, FirstProof } from './screens/Proof'
import { EditPet, EditItem, Settings } from './screens/Settings'
import { Setup } from './screens/Setup'
import { Today } from './screens/Today'
import { SessionProvider } from './session'
import type { Pet } from './types'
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
              <Route path="proof/:petId" element={<PetProof />} />
              <Route element={<NeedsPet />}>
                <Route index element={<Today />} />
                <Route path="add" element={<Add />} />
                <Route path="pets" element={<FirstPet />} />
                <Route path="pets/:id" element={<PetProfile />} />
                <Route path="pets/:id/history" element={<History />} />
                <Route path="events/:id" element={<EditEvent />} />
                <Route path="visits/:id" element={<EditVisit />} />
                <Route path="documents/:id" element={<Document />} />
                <Route path="documents/:id/log" element={<LogPage />} />
                <Route path="weights/:id" element={<EditWeight />} />
                <Route path="settings" element={<Settings />} />
                <Route path="settings/pets/:id" element={<EditPet />} />
                <Route path="settings/items/:id" element={<EditItem />} />
              </Route>
              {/* What these were called when there were only dogs. */}
              <Route path="dogs/*" element={<Renamed />} />
              <Route path="settings/dogs/*" element={<Renamed />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </MessageProvider>
      </SessionProvider>
    </BrowserRouter>
  )
}

/** Leads from an old address to the new one, which is otherwise the same. */
function Renamed() {
  const { pathname, search, hash, state } = useLocation()
  return <Navigate to={pathname.replace('/dogs', '/pets') + search + hash} state={state} replace />
}

/**
 * With no pets there is nothing to show, so every screen leads to setup. If there are some in the
 * archive it leads to Settings, which can restore them.
 */
function NeedsPet() {
  const { pathname } = useLocation()
  const { data, error } = useLoad<Pet[]>('/pets')
  const isEmpty = data?.length === 0
  const hasArchived = useHasArchived(isEmpty ? data : undefined)
  const inSettings = pathname.startsWith('/settings')
  if (isEmpty) {
    if (hasArchived === false) return <Navigate to="/setup" replace />
    if (hasArchived && !inSettings) return <Navigate to="/settings" replace />
    // Settings stays while this loads, or archiving the last pet would take its screen away.
    if (hasArchived === undefined && !inSettings) return null
  }
  // After a failure the screen is shown anyway, and says what is wrong itself.
  return data || error ? <Outlet /> : null
}

/**
 * Whether there are pets in the archive, asked each time `/pets` has answered with none. Only
 * then, and not with `useLoad`: reloading both at once after a pet is restored could show for a
 * moment that there is none in either. Null if it can't be read.
 */
function useHasArchived(none: Pet[] | undefined): boolean | null | undefined {
  const [found, setFound] = useState<boolean | null>()
  useEffect(() => {
    if (!none) return setFound(undefined)
    let isCurrent = true
    apiFetch<Pet[]>('/pets?archived=true').then(
      (pets) => isCurrent && setFound(pets.length > 0),
      () => isCurrent && setFound(null),
    )
    return () => {
      isCurrent = false
    }
  }, [none])
  return found
}
