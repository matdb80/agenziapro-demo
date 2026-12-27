import { useState } from 'react'
import type { ReactNode } from 'react'
import type { Privilegio } from '@/types'
import { useStore, haPrivilegio } from '@/lib/store'
import {
  LayoutDashboard, Building2, Users, ShoppingCart, BookOpen,
  Megaphone, Send, UserCog, Building, LogOut, RotateCcw,
} from 'lucide-react'
import { Conferma } from '@/components/comuni'

export type Vista =
  | { pagina: 'panoramica' }
  | { pagina: 'ditte' }
  | { pagina: 'clienti'; id?: string }
  | { pagina: 'ordini'; id?: string; nuovo?: boolean }
  | { pagina: 'listini' }
  | { pagina: 'promo' }
  | { pagina: 'invio-promo' }
  | { pagina: 'utenti' }
  | { pagina: 'anagrafia-agenzia' }

const VOCI: { pagina: Vista['pagina']; etichetta: string; icona: React.ElementType; privilegio?: Privilegio }[] = [
  { pagina: 'panoramica', etichetta: 'Panoramica', icona: LayoutDashboard, privilegio: 'report.visualizza' },
  { pagina: 'ditte', etichetta: 'Ditte mandanti', icona: Building2, privilegio: 'ditte.gestisci' },
  { pagina: 'clienti', etichetta: 'Clienti', icona: Users, privilegio: 'clienti.gestisci' },
  { pagina: 'ordini', etichetta: 'Ordini', icona: ShoppingCart },
  { pagina: 'listini', etichetta: 'Listini e prezzi', icona: BookOpen, privilegio: 'articoli.gestisci' },
  { pagina: 'promo', etichetta: 'Promo', icona: Megaphone, privilegio: 'promo.gestisci' },
  { pagina: 'invio-promo', etichetta: 'Invia promo', icona: Send, privilegio: 'promo.invia' },
  { pagina: 'utenti', etichetta: 'Utenti', icona: UserCog, privilegio: 'utenti.gestisci' },
  { pagina: 'anagrafia-agenzia', etichetta: 'Anagrafica agenzia', icona: Building, privilegio: 'anagrafica_agenzia.gestisci' },
]

export function Layout({
  vista,
  naviga,
  children,
}: {
  vista: Vista
  naviga: (v: Vista) => void
  children: ReactNode
}) {
  const { db, sessione, logout, ripristinaDemo } = useStore()
  const isAdmin = sessione?.ruolo === 'Amministratore'
  const paginaAttiva = vista.pagina
  const [confermaReset, setConfermaReset] = useState(false)

  const vociVisibili = VOCI.filter((v) => {
    if (!v.privilegio) return true
    return isAdmin || haPrivilegio(sessione, v.privilegio)
  })

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-20 flex w-60 flex-col border-r border-border bg-primary text-primary-foreground max-lg:w-16">
        <div className="flex items-center gap-2 px-5 py-5 max-lg:justify-center">
          {db.agenzia.logo ? (
            <img
              src={db.agenzia.logo}
              alt="Logo"
              className="h-9 w-9 shrink-0 rounded object-contain bg-white/10 p-0.5"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-accent font-bold text-accent-foreground">
              A
            </div>
          )}
          <div className="max-lg:hidden">
            <div className="font-titolo text-lg font-bold leading-tight">AgenziaPro</div>
            <div className="text-[11px] opacity-70">Gestionale agente</div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2">
          {vociVisibili.map((v) => {
            const attiva = paginaAttiva === v.pagina
            return (
              <button
                key={v.pagina} aria-label={v.etichetta}
                onClick={() => naviga({ pagina: v.pagina } as Vista)}
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium transition ${
                  attiva
                    ? 'bg-primary-foreground/15 text-primary-foreground'
                    : 'text-primary-foreground/70 hover:bg-primary-foreground/10 hover:text-primary-foreground'
                }`}
              >
                <v.icona className="h-4.5 w-4.5 shrink-0" />
                <span className="max-lg:hidden">{v.etichetta}</span>
              </button>
            )
          })}
        </nav>

        <div className="space-y-1 border-t border-primary-foreground/10 p-3">
          {isAdmin && (
            <button
              aria-label="Ripristina dati demo" onClick={() => setConfermaReset(true)}
              className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-primary-foreground/60 hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              <RotateCcw className="h-4 w-4 shrink-0" />
              <span className="max-lg:hidden">Ripristina dati demo</span>
            </button>
          )}
          <div className="flex items-center gap-3 rounded-md px-3 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent font-bold text-accent-foreground text-xs">
              {sessione?.nome?.split(' ').map((n) => n[0]).join('').slice(0, 2) ?? '?'}
            </div>
            <div className="min-w-0 flex-1 max-lg:hidden">
              <div className="truncate text-sm font-medium">{sessione?.nome}</div>
              <div className="truncate text-[11px] opacity-60">{sessione?.ruolo}</div>
            </div>
            <button
              onClick={logout}
              aria-label="Esci"
              className="text-primary-foreground/60 hover:text-primary-foreground max-lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Contenuto */}
      <main className="ml-60 flex-1 bg-background p-6 max-lg:ml-16 max-md:p-4">
        <div role="status" className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>DEMO · RC1</strong> — Dati fittizi, salvataggio nel browser. Non inserire dati aziendali reali.
        </div>
        {children}
      </main>

      <Conferma
        aperta={confermaReset}
        titolo="Ripristinare i dati demo?"
        messaggio="Tutte le modifiche fatte (ditte, clienti, ordini, promo) verranno perse e i dati dimostrativi iniziali verranno ricaricati."
        etichettaConferma="Sì, ripristina"
        onConferma={() => {
          ripristinaDemo()
          setConfermaReset(false)
        }}
        onAnnulla={() => setConfermaReset(false)}
      />
    </div>
  )
}
