import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { DB, Sessione } from '@/types'
import { generaSeed } from './seed'
import { risolviSessione } from './privilegi'
import { CHIAVE_DB, leggiArchivio } from './persistenza'
// Re-export per mantenere compatibili gli import delle schermate esistenti.
// eslint-disable-next-line react-refresh/only-export-components
export { haPrivilegio } from './privilegi'

const CHIAVE_SESSIONE = 'agenziapro-sessione-v2'

interface StoreContesto {
  db: DB
  aggiorna: (fn: (db: DB) => DB) => void
  ripristinaDemo: () => void
  sessione: Sessione | null
  login: (username: string, password: string) => string | null
  logout: () => void
}

const Ctx = createContext<StoreContesto | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [iniziale] = useState(() => {
    try { return { db: leggiArchivio(localStorage, generaSeed), errore: '' } }
    catch { return { db: generaSeed(), errore: 'Impossibile leggere l’archivio locale. I dati originali non sono stati sovrascritti.' } }
  })
  const [db, setDb] = useState<DB>(iniziale.db)
  const [erroreSalvataggio, setErroreSalvataggio] = useState('')
  const [username, setUsername] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem(CHIAVE_SESSIONE)
      return raw ? (JSON.parse(raw) as Sessione)?.username ?? null : null
    } catch {
      return null
    }
  })
  const sessione = risolviSessione(db.utenti, username)

  useEffect(() => {
    if (iniziale.errore) return
    try { localStorage.setItem(CHIAVE_DB, JSON.stringify(db)) }
    catch { setTimeout(() => setErroreSalvataggio('Salvataggio locale non riuscito. Non chiudere la pagina: le modifiche non sono garantite.'), 0) }
  }, [db, iniziale.errore])

  const aggiorna = useCallback((fn: (db: DB) => DB) => {
    setDb((prev) => fn(prev))
  }, [])

  const ripristinaDemo = useCallback(() => {
    setDb(generaSeed())
  }, [])

  const login = useCallback(
    (username: string, password: string): string | null => {
      const u = db.utenti.find(
        (x) => x.username.toLowerCase() === username.trim().toLowerCase(),
      )
      if (!u) return 'Utente non trovato: controlla il nome utente.'
      if (u.password !== password) return 'Password errata: riprova.'
      setUsername(u.username)
      localStorage.setItem(CHIAVE_SESSIONE, JSON.stringify({ username: u.username }))
      return null
    },
    [db.utenti],
  )

  const logout = useCallback(() => {
    setUsername(null)
    localStorage.removeItem(CHIAVE_SESSIONE)
  }, [])

  const valore = useMemo(
    () => ({ db, aggiorna, ripristinaDemo, sessione, login, logout }),
    [db, aggiorna, ripristinaDemo, sessione, login, logout],
  )
  if (iniziale.errore) return <div role="alert" className="p-8">{iniziale.errore} Contatta l’assistenza prima di ripristinare la demo.</div>
  return <Ctx.Provider value={valore}>{erroreSalvataggio && <div role="alert" className="bg-red-100 p-3 text-red-900">{erroreSalvataggio}</div>}{children}</Ctx.Provider>
}

// L'hook condivide intenzionalmente il contesto con il provider.
// eslint-disable-next-line react-refresh/only-export-components
export function useStore(): StoreContesto {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useStore fuori dal provider')
  return ctx
}
