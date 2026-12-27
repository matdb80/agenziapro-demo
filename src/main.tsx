import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './index.css'
import { Suggerimenti } from './components/Suggerimenti'
import App from './App.tsx'

const Connected = lazy(() => import('./Connected.tsx'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suggerimenti />
    <BrowserRouter>
      {import.meta.env.VITE_NEON_AUTH_URL ? <Suspense fallback={<p>Caricamento…</p>}><Connected /></Suspense> : <App />}
    </BrowserRouter>
  </StrictMode>,
)
