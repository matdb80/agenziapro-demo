export const fmtValuta = (n: number): string =>
  new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n)

export const fmtNumero = (n: number): string =>
  new Intl.NumberFormat('it-IT').format(n)

export const fmtData = (iso?: string): string => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('it-IT')
}

export const oggiISO = (): string => new Date().toISOString().slice(0, 10)

export const aggiungiGiorni = (iso: string, giorni: number): string => {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + giorni)
  return d.toISOString().slice(0, 10)
}

/** true se la data cade dentro [dal, al] (estremi opzionali) */
export const inValidita = (data: string, dal?: string, al?: string): boolean => {
  if (dal && data < dal) return false
  if (al && data > al) return false
  return true
}

let counter = 0
export const nuovoId = (prefisso: string): string =>
  `${prefisso}_${Date.now().toString(36)}_${(counter++).toString(36)}${Math.random().toString(36).slice(2, 7)}`

/** Parsing di un numero digitato in formato italiano (1.234,56) o standard */
export const parseNumeroIT = (s: string): number | null => {
  const pulito = s.trim().replace(/\./g, '').replace(',', '.')
  if (pulito === '') return null
  const n = Number(pulito)
  return isNaN(n) ? null : n
}
