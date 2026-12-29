import '@fontsource-variable/figtree'
import './styles/tokens.css'
import './styles/base.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from './App.tsx'
import { resume } from './forms/useDraft.ts'
import { watchConnection } from './online.ts'
import { keepProof } from './proofStore.ts'
import { openOffline } from './serviceWorker.ts'

resume()
watchConnection()
keepProof()
openOffline()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
