import type { Privilegio, Sessione, Utente } from '@/types'
import { PRIVILEGI } from '@/types'

export function privilegiDefault(ruolo: Utente['ruolo']): Privilegio[] {
  switch (ruolo) {
    case 'Amministratore': return [...PRIVILEGI]
    case 'Ufficio ordini': return ['ordini.crea', 'ordini.modifica', 'ordini.inoltra', 'ordini.elimina', 'clienti.gestisci', 'promo.gestisci', 'promo.invia', 'anagrafica_agenzia.gestisci', 'report.visualizza']
    case 'Sola lettura': return ['report.visualizza']
  }
}

export const haPrivilegio = (sessione: Sessione | null, privilegio: Privilegio): boolean =>
  !!sessione && (sessione.ruolo === 'Amministratore' || sessione.privilegi.includes(privilegio))

export function sessioneDaUtente(u: Utente): Sessione {
  return { username: u.username, nome: u.nome, ruolo: u.ruolo, privilegi: u.privilegi ?? privilegiDefault(u.ruolo) }
}

export function risolviSessione(utenti: readonly Utente[], username: string | null): Sessione | null {
  const u = utenti.find(x => x.username === username)
  return u ? sessioneDaUtente(u) : null
}
