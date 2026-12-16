import type { LivelloPremio, Ordine } from '@/types'
import { round2 } from './pricing'

type OrdinePremio = Pick<Ordine, 'clienteId' | 'dittaId' | 'data' | 'stato' | 'imponibile'>

/** Stima demo: ordini inoltrati, per data ordine nell'anno solare, al netto dell'IVA. Non sono fatture. */
export function imponibileOrdiniAnnuale(clienteId: string, dittaId: string, anno: number, ordini: readonly OrdinePremio[]): number {
  return round2(ordini
    .filter((o) => o.clienteId === clienteId && o.dittaId === dittaId
      && o.stato === 'Inoltrato' && o.data.slice(0, 4) === String(anno))
    .reduce((sum, o) => sum + o.imponibile, 0))
}

/** Il livello più alto raggiunto si applica all'intera base, non solo all'eccedenza. */
export function stimaPremio(base: number, livelli: readonly LivelloPremio[]) {
  const ordinati = [...livelli].sort((a, b) => a.obiettivoFatturato - b.obiettivoFatturato)
  const livelloAttivo = ordinati.filter((l) => base >= l.obiettivoFatturato).at(-1) ?? null
  const prossimoLivello = ordinati.find((l) => base < l.obiettivoFatturato)
  return {
    livelloAttivo,
    prossimoLivello,
    premioMaturato: livelloAttivo ? round2(base * livelloAttivo.percentualePremio / 100) : 0,
  }
}

export function validaLivelliPremio(valori: readonly { obiettivo: string; percentuale: string }[]) {
  const err: string[] = []
  const livelli: LivelloPremio[] = []
  if (valori.length > 3) err.push('Sono consentiti al massimo tre livelli.')
  valori.forEach((l, i) => {
    const ob = Number(l.obiettivo.replace(',', '.'))
    const pct = Number(l.percentuale.replace(',', '.'))
    if (!l.obiettivo.trim() || !Number.isFinite(ob) || ob <= 0) {
      err.push(`Livello ${i + 1}: inserisci un obiettivo fatturato maggiore di zero.`)
      return
    }
    if (!l.percentuale.trim() || !Number.isFinite(pct) || pct < 0.1 || pct > 50) {
      err.push(`Livello ${i + 1}: inserisci una percentuale premio tra 0,1% e 50%.`)
      return
    }
    livelli.push({ obiettivoFatturato: ob, percentualePremio: pct })
  })
  if (livelli.length === 0) err.push('Inserisci almeno un livello con obiettivo e percentuale.')
  livelli.sort((a, b) => a.obiettivoFatturato - b.obiettivoFatturato)
  for (let i = 1; i < livelli.length; i++) {
    if (livelli[i].obiettivoFatturato <= livelli[i - 1].obiettivoFatturato) {
      err.push(`Il livello ${i + 1} ha un obiettivo minore o uguale al livello ${i}: gli obiettivi devono essere crescenti.`)
    }
    if (livelli[i].percentualePremio <= livelli[i - 1].percentualePremio) {
      err.push(`Il livello ${i + 1} ha una percentuale minore o uguale al livello ${i}: a un fatturato maggiore deve corrispondere sempre un premio percentuale maggiore.`)
    }
  }
  return { err, livelli }
}
