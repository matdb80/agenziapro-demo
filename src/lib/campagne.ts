import { z } from 'zod'
import { nuovaBozza } from './bozze'

const dec = z.number().positive().max(9999999)
export const regola = z
  .object({
    codice: z.string().trim().min(1).max(120),
    tipo: z.enum(['netto', 'extra']),
    soglia: dec.nullable(),
    listino: z.number().min(0).lt(10000000).nullable(),
    valore: dec,
  })
  .strict()
export const campagna = z
  .object({
    id: z.uuid(),
    revisione: z.int().min(0).max(2147483646),
    nome: z.string().trim().min(1).max(120),
    anno: z.int().min(2000).max(2100),
    dal: z.iso.date(),
    al: z.iso.date(),
    stato: z.enum(['bozza', 'attiva', 'sospesa']),
    documento: z.uuid().nullable(),
    provvigione: z.number().min(0).max(100).multipleOf(0.01).nullable(),
    righe: z.array(regola).min(1).max(500),
  })
  .strict()
  .refine((c) => c.dal <= c.al)
export const esiti = ['Chiamato', 'Interessato', 'Richiamare', 'Non interessato', 'Visitato'] as const
export type Regola = z.infer<typeof regola>
export type Campagna = z.infer<typeof campagna>
export type RigaLetta = Regola & { descrizione: string; um: string }
export type Testata = Omit<Campagna, 'righe'> & { n: number; file: string | null }
export type Scheda = Testata & { righe: RigaLetta[] }
export type Controllo = {
  errore: string | null
  conflitto: boolean
  clienti: number
  esclusi: number
  prezzo: number | null
  descrizione: string | null
  um: string | null
}
export type Verifica = { ok: boolean; salvata: boolean; controlli: Controllo[] }
export type Destinatario = {
  id: string
  codice: string
  nome: string
  zona: string
  articoli: number
  famiglia: number
  ultima: string | null
  contatti: number
  invii: number
}
export type Report = {
  clienti: Destinatario[]
  registro: { id: string; cliente: string; esito: string; istante: string }[]
  risultati: {
    ordini: number
    clienti: number
    importo: number
    precedente: number
    stima: number | null
    bozze: number
    valore_bozze: number
    inviate: number
    simulate: number
  }
}
export type Segnale = {
  nome?: string
  applicata?: boolean
  prezzo?: number | null
  ordinario?: number
  risparmio?: number
  motivo?: string
  prossima?: { nome: string; quantita: number; mancano: number; netto: number; importo: number; delta: number }
}
export function nuovaCampagna(): Campagna {
  const dal = nuovaBozza().data_ordine
  const fine = new Date(dal)
  fine.setUTCDate(fine.getUTCDate() + 29)
  return {
    id: crypto.randomUUID(),
    revisione: 0,
    nome: '',
    anno: Number(dal.slice(0, 4)),
    dal,
    al: fine.toISOString().slice(0, 10),
    stato: 'bozza',
    documento: null,
    provvigione: null,
    righe: [],
  }
}
export function stato(c: Pick<Campagna, 'dal' | 'al' | 'stato'>, oggi = nuovaBozza().data_ordine) {
  return c.stato === 'bozza'
    ? 'Bozza'
    : c.stato === 'sospesa'
      ? 'Sospesa'
      : oggi < c.dal
        ? 'Programmata'
        : oggi > c.al
          ? 'Scaduta'
          : 'In corso'
}
export function priorita(c: Destinatario) {
  return c.articoli > 0 ? 'Acquisto diretto' : c.famiglia > 0 ? 'Stessa famiglia' : 'Da esplorare'
}
