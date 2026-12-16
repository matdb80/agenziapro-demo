import type { Articolo, Cliente, Ordine, Promo, RigaOrdine } from '@/types'
import { inValidita } from './format'

export const round2 = (n: number) => Math.round(n * 100) / 100

/** Applica lo sconto manuale conservando quantità e controlli minimi della riga. */
export function applicaScontoManuale(riga: RigaOrdine, scontoRichiesto: number): RigaOrdine {
  if (!Number.isFinite(scontoRichiesto)) return riga
  const sconto = round2(Math.max(0, Math.min(99.99, scontoRichiesto)))
  const prezzoNetto = round2(riga.prezzoListino * (1 - sconto / 100))
  return { ...riga, scontoRiga: sconto, prezzoNetto, importo: round2(prezzoNetto * riga.quantita),
    scontoEtichetta: `${sconto}% (manuale)`, fonte: 'manuale' }
}

export type StatoPromo = 'In corso' | 'Programmata' | 'Scaduta'

export function statoPromo(p: Promo, oggi: string): StatoPromo {
  if (oggi < p.dal) return 'Programmata'
  if (oggi > p.al) return 'Scaduta'
  return 'In corso'
}

function promoPerArticolo(promo: Promo[], art: Articolo, dataOrdine: string): Promo | undefined {
  const attive = promo.filter(
    (p) => p.inPromo && p.dittaId === art.dittaId && inValidita(dataOrdine, p.dal, p.al),
  )
  // priorità: promo sull'articolo, poi sulla famiglia
  return (
    attive.find((p) => p.target === 'articolo' && p.codiceArticolo === art.codice) ??
    attive.find((p) => p.target === 'famiglia' && p.famiglia === art.famiglia)
  )
}

function scontoSpecialePerArticolo(cliente: Cliente, art: Articolo, dataOrdine: string) {
  const validi = cliente.scontiSpeciali.filter((s) => inValidita(dataOrdine, s.dal, s.al))
  return (
    validi.find((s) => s.target === 'articolo' && s.codiceArticolo === art.codice) ??
    validi.find((s) => s.target === 'famiglia' && s.famiglia === art.famiglia)
  )
}

function quantitaMinimaPerArticolo(cliente: Cliente, art: Articolo): number | undefined {
  return cliente.quantitaMinime.find((q) => q.codiceArticolo === art.codice)?.minima
}

/**
 * Regola di calcolo §4 — ordine di priorità:
 * 1. prezzo netto cliente (se in validità)
 * 2. promo attiva (con soglia o senza vincoli)
 * 3. listino − sconto riga cliente (+ eventuale sconto speciale)
 * + controllo quantità minima
 */
export function calcolaRiga(
  art: Articolo,
  cliente: Cliente,
  promo: Promo[],
  quantita: number,
  dataOrdine: string,
): RigaOrdine {
  let prezzoNetto = art.prezzoListino
  let etichetta = 'listino'
  let fonte: RigaOrdine['fonte'] = 'standard'

  // 1. Prezzo netto cliente
  const netto = cliente.prezziNetti.find(
    (p) => p.codiceArticolo === art.codice && inValidita(dataOrdine, p.dal, p.al),
  )
  if (netto) {
    prezzoNetto = netto.prezzo
    etichetta = 'prezzo netto'
    fonte = 'netto'
  } else {
    // 2. Promo attiva
    const p = promoPerArticolo(promo, art, dataOrdine)
    let promoApplicata = false
    if (p) {
      const sopraSoglia = p.soglia === undefined || quantita >= p.soglia
      if (sopraSoglia) {
        if (p.modalita === 1) {
          const scontoTot = cliente.scontoRiga + p.valore
          prezzoNetto = round2(art.prezzoListino * (1 - scontoTot / 100))
          etichetta = `promo −${p.valore}% oltre ${p.soglia} ${art.um} (${cliente.scontoRiga}% + ${p.valore}%)`
          promoApplicata = true
        } else if (p.modalita === 2) {
          prezzoNetto = p.valore
          etichetta = `prezzo promo oltre ${p.soglia} ${art.um}`
          promoApplicata = true
        } else if (p.modalita === 3) {
          const scontoTot = cliente.scontoRiga + p.valore
          prezzoNetto = round2(art.prezzoListino * (1 - scontoTot / 100))
          etichetta = `promo −${p.valore}% (${cliente.scontoRiga}% + ${p.valore}%)`
          promoApplicata = true
        } else {
          prezzoNetto = p.valore
          etichetta = 'prezzo promo'
          promoApplicata = true
        }
        if (promoApplicata) fonte = 'promo'
      }
    }
    // 3. Listino − sconti
    if (!promoApplicata) {
      const speciale = scontoSpecialePerArticolo(cliente, art, dataOrdine)
      if (speciale && speciale.tipo === 'netto') {
        prezzoNetto = speciale.valore
        etichetta = 'sconto speciale (prezzo netto)'
      } else {
        const sconti: number[] = []
        if (cliente.scontoRiga > 0) sconti.push(cliente.scontoRiga)
        if (speciale && speciale.tipo === 'percentuale') sconti.push(speciale.valore)
        prezzoNetto = art.prezzoListino
        for (const s of sconti) prezzoNetto = round2(prezzoNetto * (1 - s / 100))
        etichetta = sconti.length > 0 ? sconti.map((s) => `${s}%`).join(' + ') : 'listino'
      }
    }
  }

  // 4. Quantità minima
  let avvisoMinima: string | undefined
  const minima = quantitaMinimaPerArticolo(cliente, art)
  if (minima !== undefined && quantita < minima) {
    avvisoMinima = `Quantità minima non rispettata: minimo ${minima} ${art.um}, inseriti ${quantita}`
  }

  const scontoRiga = art.prezzoListino > 0 ? round2((1 - prezzoNetto / art.prezzoListino) * 100) : 0

  return {
    codiceArticolo: art.codice,
    descrizione: art.descrizione,
    um: art.um,
    quantita,
    prezzoListino: art.prezzoListino,
    scontoRiga,
    scontoEtichetta: etichetta,
    prezzoNetto,
    importo: round2(prezzoNetto * quantita),
    fonte,
    avvisoMinima,
  }
}

/** Ricalcola imponibile/IVA/totale applicando lo sconto di testata del cliente */
export function ricalcolaOrdine<T extends { righe: RigaOrdine[] }>(
  base: T & Omit<Ordine, 'imponibileLordo' | 'scontoTestataPct' | 'imponibile' | 'iva' | 'totale'>,
  scontoTestataPct: number,
): Ordine {
  const imponibileLordo = round2(base.righe.reduce((s, r) => s + r.importo, 0))
  const imponibile = round2(imponibileLordo * (1 - scontoTestataPct / 100))
  const iva = round2(imponibile * 0.22)
  const totale = round2(imponibile + iva)
  return { ...base, imponibileLordo, scontoTestataPct, imponibile, iva, totale }
}

/** Verifica pre-inoltro: restituisce la lista dei problemi (vuota = tutto ok) */
export function problemiInoltro(ordine: Ordine, cliente: Cliente | undefined): string[] {
  const problemi: string[] = []
  if (!cliente) problemi.push('Manca il cliente: scegli un cliente prima di inoltrare.')
  if (!ordine.data) problemi.push('Manca la data dell\'ordine.')
  if (ordine.righe.length === 0) problemi.push('L\'ordine non ha righe: aggiungi almeno un articolo.')
  ordine.righe.forEach((r, i) => {
    if (!r.codiceArticolo) problemi.push(`Riga ${i + 1}: codice articolo mancante.`)
    if (r.quantita <= 0) problemi.push(`Riga ${i + 1}: quantità non valida (${r.descrizione}).`)
    if (r.avvisoMinima) problemi.push(`Riga ${i + 1} (${r.codiceArticolo}): ${r.avvisoMinima}. Correggi la quantità per poter inoltrare.`)
  })
  return problemi
}
