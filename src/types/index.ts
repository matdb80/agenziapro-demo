export type Ruolo = 'Amministratore' | 'Ufficio ordini' | 'Sola lettura'

export type Privilegio =
  | 'ordini.crea'
  | 'ordini.modifica'
  | 'ordini.inoltra'
  | 'ordini.elimina'
  | 'clienti.gestisci'
  | 'ditte.gestisci'
  | 'articoli.gestisci'
  | 'promo.gestisci'
  | 'promo.invia'
  | 'anagrafica_agenzia.gestisci'
  | 'utenti.gestisci'
  | 'report.visualizza'

export const PRIVILEGI: Privilegio[] = [
  'ordini.crea',
  'ordini.modifica',
  'ordini.inoltra',
  'ordini.elimina',
  'clienti.gestisci',
  'ditte.gestisci',
  'articoli.gestisci',
  'promo.gestisci',
  'promo.invia',
  'anagrafica_agenzia.gestisci',
  'utenti.gestisci',
  'report.visualizza',
]

export const PRIVILEGI_LABEL: Record<Privilegio, string> = {
  'ordini.crea': 'Ordini — crea',
  'ordini.modifica': 'Ordini — modifica',
  'ordini.inoltra': 'Ordini — inoltra',
  'ordini.elimina': 'Ordini — elimina',
  'clienti.gestisci': 'Clienti — gestisci',
  'ditte.gestisci': 'Ditte mandanti — gestisci',
  'articoli.gestisci': 'Articoli/listini — gestisci',
  'promo.gestisci': 'Promozioni — gestisci',
  'promo.invia': 'Promozioni — invia',
  'anagrafica_agenzia.gestisci': 'Anagrafica agenzia — gestisci',
  'utenti.gestisci': 'Utenti — gestisci',
  'report.visualizza': 'Dashboard e report',
}

export const PRIVILEGI_GRUPPO: Record<string, Privilegio[]> = {
  Ordini: ['ordini.crea', 'ordini.modifica', 'ordini.inoltra', 'ordini.elimina'],
  Clienti: ['clienti.gestisci'],
  Ditte: ['ditte.gestisci'],
  Articoli: ['articoli.gestisci'],
  Promozioni: ['promo.gestisci', 'promo.invia'],
  Agenzia: ['anagrafica_agenzia.gestisci'],
  Utenti: ['utenti.gestisci'],
  Report: ['report.visualizza'],
}

export interface Utente {
  id: string
  nome: string
  email: string
  username: string
  ruolo: Ruolo
  password: string
  privilegi?: Privilegio[] // se undefined, si usano i default del ruolo
}

export interface Ditta {
  id: string
  ragioneSociale: string
  settore: string
  partitaIva: string
  codiceFiscale: string
  via: string
  cap: string
  citta: string
  provincia: string
  telefono: string
  emailOrdini: string
  pec: string
  sdi: string
  porto: string
  pagamento: string
  note: string
  attiva: boolean
}

export type TipoScontoSpeciale = 'percentuale' | 'netto'

export interface ScontoSpeciale {
  id: string
  target: 'articolo' | 'famiglia'
  codiceArticolo?: string
  famiglia?: string
  tipo: TipoScontoSpeciale
  valore: number // % oppure prezzo netto
  dal?: string // ISO date o undefined = senza scadenza
  al?: string
}

export interface PrezzoNetto {
  id: string
  codiceArticolo: string
  prezzo: number
  dal?: string
  al?: string
}

export interface QuantitaMinima {
  id: string
  codiceArticolo: string
  minima: number
}

export interface LivelloPremio {
  obiettivoFatturato: number // euro — soglia da raggiungere
  percentualePremio: number // % — sul fatturato effettivamente sviluppato
}

export interface PremioFineAnno {
  id: string
  dittaId: string // a quale ditta mandante si riferisce il premio
  livelli: LivelloPremio[] // max 3, ordinati per obiettivo crescente
  note?: string
}

export interface Cliente {
  id: string
  dittaId: string
  ragioneSociale: string
  via: string
  cap: string
  citta: string
  provincia: string
  telefono: string
  email: string
  referente: string
  scontoRiga: number // %
  scontoTestata: number // %
  pagamento: string
  note: string
  attivo: boolean
  scontiSpeciali: ScontoSpeciale[]
  prezziNetti: PrezzoNetto[]
  quantitaMinime: QuantitaMinima[]
  premiFineAnno: PremioFineAnno[]
}

export interface Articolo {
  id: string
  dittaId: string
  codice: string
  descrizione: string
  famiglia: string
  um: string
  prezzoListino: number
  listino: string
}

export type ModalitaPromo = 1 | 2 | 3 | 4

export interface Promo {
  id: string
  dittaId: string
  descrizione: string
  target: 'articolo' | 'famiglia'
  codiceArticolo?: string
  famiglia?: string
  inPromo: boolean
  dal: string // ISO
  al: string // ISO
  modalita: ModalitaPromo
  valore: number // % o prezzo
  soglia?: number // obbligatoria per modalità 1-2
}

export type StatoOrdine = 'Bozza' | 'Da inoltrare' | 'Inoltrato'
export type FontePrezzo = 'netto' | 'promo' | 'standard' | 'manuale'

export interface RigaOrdine {
  codiceArticolo: string
  descrizione: string
  um: string
  quantita: number
  prezzoListino: number
  scontoRiga: number // % sconto applicato sulla riga (modificabile manualmente)
  scontoEtichetta: string
  prezzoNetto: number
  importo: number
  fonte: FontePrezzo
  avvisoMinima?: string
}

export interface Ordine {
  id: string
  numero: string
  data: string // ISO
  clienteId: string
  dittaId: string
  riferimento: string
  righe: RigaOrdine[]
  imponibileLordo: number
  scontoTestataPct: number
  imponibile: number
  iva: number
  totale: number
  stato: StatoOrdine
  dataInoltro?: string
}

export interface InvioPromo {
  id: string
  data: string
  dittaId: string
  destinatari: number
  tipoContenuto: 'pdf' | 'testo'
  nomeFile?: string
  testo?: string
  oggetto: string
  messaggio: string
  stato: 'Inviato'
}

export interface Agenzia {
  ragioneSociale: string
  via: string
  cap: string
  citta: string
  provincia: string
  telefono: string
  email: string
  pec: string
  partitaIva: string
  codiceFiscale: string
  rea: string
  capitaleSociale: string
  rappresentante: string
  ruoloRappresentante: string
  logo?: string // base64
}

export interface DB {
  version: number
  agenzia: Agenzia
  ditte: Ditta[]
  clienti: Cliente[]
  articoli: Articolo[]
  promo: Promo[]
  ordini: Ordine[]
  inviiPromo: InvioPromo[]
  utenti: Utente[]
  prossimoNumeroOrdine: number
}

export interface Sessione {
  username: string
  nome: string
  ruolo: Ruolo
  privilegi: Privilegio[]
}
