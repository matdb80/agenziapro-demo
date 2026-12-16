import type { Agenzia, DB, PremioFineAnno } from '@/types'
import { privilegiDefault } from './privilegi'
import { round2 } from './pricing'

export const CHIAVE_DB = 'agenziapro-db-v2'
export const CHIAVE_DB_PRECEDENTE = 'agenziapro-db-v1'

/** Migrazione non distruttiva: aggiunge solo campi mancanti, non ricostruisce gli archivi. */
export function normalizzaDB(raw: string, agenziaDefault: () => Agenzia): DB {
  const db = JSON.parse(raw) as DB
  if (!db || ![1, 2].includes(db.version)) throw new Error('Versione archivio non supportata.')
  for (const k of ['ditte', 'clienti', 'articoli', 'promo', 'ordini', 'inviiPromo', 'utenti'] as const) {
    if (!Array.isArray(db[k])) throw new Error(`Archivio non valido: manca ${k}.`)
  }
  if (!Number.isSafeInteger(db.prossimoNumeroOrdine) || db.prossimoNumeroOrdine < 1) throw new Error('Progressivo ordini non valido.')
  return { ...db, version: 2, agenzia: db.agenzia ?? agenziaDefault(),
    clienti: db.clienti.map(c => ({ ...c, premiFineAnno: (c.premiFineAnno ?? []).map(p => {
      if (Array.isArray(p.livelli)) return p
      const storico = p as PremioFineAnno & { obiettivoFatturato?: number; percentualePremio?: number }
      if (typeof storico.obiettivoFatturato !== 'number' || typeof storico.percentualePremio !== 'number') throw new Error('Premio storico non riconosciuto.')
      return { ...p, livelli: [{ obiettivoFatturato: storico.obiettivoFatturato, percentualePremio: storico.percentualePremio }] }
    }) })),
    ordini: db.ordini.map(o => ({ ...o, righe: o.righe.map(r => ({ ...r,
      scontoRiga: r.scontoRiga ?? (r.prezzoListino > 0 ? round2((1 - r.prezzoNetto / r.prezzoListino) * 100) : 0) })) })),
    utenti: db.utenti.map(u => ({ ...u, privilegi: u.privilegi ?? privilegiDefault(u.ruolo) })) }
}

export function leggiArchivio(storage: Pick<Storage, 'getItem'>, generaDemo: () => DB): DB {
  const raw = storage.getItem(CHIAVE_DB) ?? storage.getItem(CHIAVE_DB_PRECEDENTE)
  return raw === null ? generaDemo() : normalizzaDB(raw, () => generaDemo().agenzia)
}
