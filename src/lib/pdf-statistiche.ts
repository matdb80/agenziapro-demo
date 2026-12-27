import { dateIt } from './order-entry'
import { denaro, inchiostro, ModuloAgenda, numeroIt, rosa, rubino, secondario, type Valore } from './pdf-agenda'
import type { Cliente, Report, SchedaStatistica } from './statistiche'

// Gli imponibili di ordine sono NUMERIC(20,4). Evitiamo conversioni in virgola
// mobile e manteniamo la distinzione di SUM tra dati assenti e un totale nullo.
function decimillesimi(v: Valore): bigint | null {
  if (v === null) return null
  const parti = /^(-?\d+)(?:\.(\d{1,4}))?$/.exec(String(v))
  if (!parti) throw Error('Importo non valido nelle statistiche. Aggiorna i dati e riprova.')
  return BigInt(parti[1] + (parti[2] ?? '').padEnd(4, '0'))
}

function sommaImporti(valori: Valore[]) {
  let somma: bigint | null = null
  for (const valore of valori) {
    const n = decimillesimi(valore)
    if (n !== null) somma = (somma ?? 0n) + n
  }
  return somma
}

// Arrotondamento commerciale solo per la stampa. I bigint sono già in decimillesimi.
function ordinatoIt(v: Valore | bigint, valuta?: string) {
  const n = typeof v === 'bigint' ? v : decimillesimi(v)
  if (n === null) return '—'
  const centesimi = ((n < 0n ? -n : n) + 50n) / 100n
  const parteIntera = (centesimi / 100n).toLocaleString('it-IT', { useGrouping: true })
  const decimali = String(centesimi % 100n).padStart(2, '0')
  const suffisso = valuta ? ' ' + (valuta === 'EUR' ? '€' : valuta) : ''
  return (n < 0n && centesimi > 0n ? '-' : '') + parteIntera + ',' + decimali + suffisso
}

function variazione(oggi: Valore | bigint, prima: Valore | bigint, ordini: number | null) {
  if (!ordini && Number(prima) > 0) return 'Fermo'
  if (oggi == null || Number(prima) <= 0) return '—'
  const delta = Number(oggi) / Number(prima) - 1
  return delta.toLocaleString('it-IT', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 })
}

const prezzi = (c: Cliente) => c.incomplete ? ['Dettaglio incompleto'] :
  c.prezzi.length ? c.prezzi.map(p => numeroIt(p.prezzo, 3) + ' / ' + p.um) : ['—']

function quadro(doc: ModuloAgenda, voci: [string, string, string][]) {
  doc.spazio(26)
  const w = doc.larghezza / voci.length
  voci.forEach(([titolo, valore, nota], i) => {
    const x = 14 + i * w
    doc.rett(x, doc.y, w, 22, i === 0 ? rubino : i % 2 ? rosa : '#f6f5f7')
    doc.testo(titolo, x + 3, doc.y + 5.2, 8, true, i ? secondario : '#ffffff', false, w - 6)
    doc.testo(valore, x + 3, doc.y + 12.2, 13, true, i ? inchiostro : '#ffffff', false, w - 6)
    doc.testo(nota, x + 3, doc.y + 18.1, 8, false, i ? secondario : '#ffffff', false, w - 6)
  })
  doc.y += 27
}

const conta = (n: number) => numeroIt(n) + (n === 1 ? ' ordine' : ' ordini')
const periodo = (r: Report) => dateIt(r.dal) + ' - ' + dateIt(r.al)
const avvertenza = 'Ordinato netto, IVA e bozze escluse. I totali sono calcolati prima di arrotondare i singoli importi ai centesimi. Lo storico caricato può essere incompleto. Il trattino indica un dato assente o non confrontabile.'

function mesi(doc: ModuloAgenda, d: SchedaStatistica) {
  const etichette = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre']
  const n = Number(d.al.slice(5, 7))
  const serie = Array.from({ length: n }, (_, i) => d.mesi.find(m => m.mese === i + 1))
  const valori = d.mesi.flatMap(m => [Number(m.ordinato), Number(m.precedente)])
  const minimo = Math.min(0, ...valori), massimo = Math.max(0, ...valori)
  const scala = 72 / (massimo - minimo || 1), zero = 43 - minimo * scala
  const prima = '#666f86'
  doc.spazio(13 + n * 5.3)
  doc.sezione('Andamento mensile  ·  ' + d.valuta)
  doc.rett(137, doc.y - 7, 4, 2.4, rubino)
  doc.rett(173, doc.y - 7, 4, 2.4, prima)
  doc.testo(d.al.slice(0,4), 156, doc.y - 4.4, 8, true, rubino, true)
  doc.testo(d.prima_al.slice(0,4), 192, doc.y - 4.4, 8, true, prima, true)
  serie.forEach((m, i) => {
    if (i % 2 === 0) doc.rett(14, doc.y, 182, 5.3, '#f8f7f9')
    doc.testo(etichette[i], 16, doc.y + 3.7, 8.5)
    doc.rett(zero, doc.y + 0.6, 0.15, 4, '#a7a5aa')
    const barra = (v: Valore, y: number, colore: string) => {
      const lun = Number(v) * scala
      if (lun) doc.rett(zero + Math.min(lun, 0), y, Math.abs(lun), 1.55, colore)
    }
    barra(m?.ordinato ?? null, doc.y + 0.8, rubino)
    barra(m?.precedente ?? null, doc.y + 2.85, prima)
    doc.testo(ordinatoIt(m?.ordinato ?? null), 156, doc.y + 3.7, 8.5, true, rubino, true, 35)
    doc.testo(ordinatoIt(m?.precedente ?? null), 192, doc.y + 3.7, 8.5, false, secondario, true, 34)
    doc.y += 5.3
  })
  doc.y += 5
}

export function pdfCliente(r: SchedaStatistica, mandante: string, id: string) {
  const c = r.dati[0]
  if (!r.ordini || r.totale !== 1 || r.dati.length !== 1 || !c || c.id !== id || !Array.isArray(r.mesi))
    throw Error('Scheda cliente non disponibile. Aggiorna i dati e riprova.')
  // Evita un documento incoerente se lo storico è cambiato tra due letture.
  for (const k of ['ordinato', 'precedente'] as const) {
    const totale = decimillesimi(r[k])
    if (sommaImporti(r.mesi.map(m => m[k])) !== totale || decimillesimi(c[k]) !== totale)
      throw Error('Gli importi mensili e i totali del cliente non coincidono. Aggiorna le statistiche e riprova.')
  }
  const doc = new ModuloAgenda({
    titolo: 'STATISTICHE CLIENTE', sezione: 'AGENDA   /   ANALISI COMMERCIALE',
    riferimento: 'Cliente ' + c.codice_cliente, data: periodo(r),
    piede: 'Agenda  ·  Uso interno  ·  ' + c.codice_cliente + '  ·  ' + mandante + '  ·  ' + r.valuta,
  })
  const anno = r.al.slice(0, 4), prec = r.prima_al.slice(0, 4)
  doc.coppia(['Cliente' + (c.provincia ? '  /  ' + c.provincia : ''), c.ragione_sociale], ['Mandante', mandante], true)
  doc.y += 2
  quadro(doc, [
    ['Ordinato ' + anno, ordinatoIt(r.ordinato, r.valuta), conta(r.numero)],
    ['Pari periodo ' + prec, ordinatoIt(r.precedente, r.valuta), conta(r.numero_prec)],
    ['Variazione', variazione(r.ordinato, r.precedente, r.numero), 'Rispetto al ' + dateIt(r.prima_al)],
    ['Ordine medio', denaro(c.medio, r.valuta), 'Ultimo ' + (c.ultimo ? dateIt(c.ultimo) : '—')],
  ])
  mesi(doc, r)
  const anni = r.anni.filter(a => !a.intero)
  doc.spazio(25)
  doc.sezione('Confronto storico  ·  ' + r.valuta)
  doc.tabella([
    {nome:'Dal 01/01 al', mm:26, forte:true}, {nome:'Ordinato', mm:28, destra:true, forte:true},
    {nome:'Ordini', mm:16, destra:true}, {nome:'Ordine medio', mm:27, destra:true},
    {nome:'Pezzi', mm:26, destra:true}, {nome:'Netto / pz', mm:24, destra:true},
    {nome:'Anno intero', mm:35, destra:true},
  ], anni.map(a => [dateIt(a.al), ordinatoIt(a.ordinato), numeroIt(a.numero), numeroIt(a.medio, 2),
    numeroIt(a.pezzi, 0, 6), numeroIt(a.unitario, 3), ordinatoIt(r.anni.find(v => v.intero && v.anno === a.anno)?.ordinato ?? null),
  ]), 8)
  doc.paragrafo('Netto medio di riga nel periodo (' + r.valuta + ')   ·   ' + prezzi(c).join('     /     '), rubino, 9.5)
  doc.paragrafo(avvertenza + ' Prezzi medi di riga prima dello sconto di testata, separati per unità di misura. La colonna Anno intero riguarda i soli anni precedenti.')
  if (anni.some(a => a.altre_um)) doc.paragrafo('Le colonne Pezzi e Netto / pz escludono le righe con altre unità di misura.')
  if (anni.some(a => a.incomplete)) doc.paragrafo('Pezzi e netto per pezzo sono omessi se il dettaglio delle righe è incompleto.', rubino)
  if (r.attesa) doc.paragrafo('Il periodo comprende ' + conta(r.attesa) + ' da inoltrare per ' + denaro(r.valore_attesa, r.valuta) + '.')
  if (r.archivio) doc.paragrafo('Nei due periodi a confronto resta da verificare lo stato di ' + conta(r.archivio) + ' in archivio.')
  return doc.fineDocumento()
}

const gruppi: Record<string, string> = { tutti: 'Tutti i clienti', attivi: 'Con ordini', fermi: 'Senza riordini', calo: 'Ordinato in calo' }
const ordinamenti: Record<string, string> = { cliente: 'ragione sociale', ordinato: 'ordinato più alto',
  calo: 'calo maggiore in valore', ultimo: 'ordine più recente', frequenza: 'numero di ordini' }

export function pdfElenco(r: Report, mandante: string, filtri: { gruppo: string; ordine: string; termine: string }) {
  if (!r.ordini || !r.dati.length || r.dati.length !== r.totale || new Set(r.dati.map(c => c.id)).size !== r.totale)
    throw Error('Elenco incompleto. Aggiorna i dati e riprova.')
  const doc = new ModuloAgenda({
    titolo: 'STATISTICHE PER CLIENTE', sezione: 'AGENDA   /   ANALISI COMMERCIALE',
    riferimento: r.totale + (r.totale === 1 ? ' cliente' : ' clienti'), data: periodo(r), orizzontale: true,
    piede: 'Agenda  ·  Uso interno  ·  ' + mandante + '  ·  ' + periodo(r) + '  ·  ' + r.valuta,
  })
  const curr = sommaImporti(r.dati.map(c => c.ordinato))
  const prec = sommaImporti(r.dati.map(c => c.precedente))
  const n = r.dati.reduce((tot, c) => tot + (c.numero ?? 0), 0)
  const attivi = r.dati.filter(c => c.numero).length
  const a = r.al.slice(0, 4), b = r.prima_al.slice(0, 4)
  doc.paragrafo(mandante + '   /   ' + gruppi[filtri.gruppo] + (filtri.termine ? '   /   Ricerca «' + filtri.termine + '»' : '') +
    '   /   In ordine per ' + ordinamenti[filtri.ordine], inchiostro, 10)
  doc.y += 2
  quadro(doc, [
    ['Ordinato ' + a, ordinatoIt(curr, r.valuta), conta(n)],
    ['Pari periodo ' + b, ordinatoIt(prec, r.valuta), 'Fino al ' + dateIt(r.prima_al)],
    ['Variazione', variazione(curr, prec, n), 'Sul pari periodo'],
    ['Clienti con ordini', numeroIt(attivi) + ' su ' + numeroIt(r.totale), 'Nella selezione'],
  ])
  doc.paragrafo('I totali riguardano tutti i clienti selezionati. ' + avvertenza)
  doc.paragrafo('Importi in ' + r.valuta + '. Il netto medio di riga è distinto per unità di misura, prima dello sconto di testata. Ultimo ordine considera tutto lo storico fino alla data selezionata.')
  doc.tabella([
    { nome:'Cliente', mm:67, forte:true }, { nome:'Ordini', mm:16, destra:true },
    { nome:'Ordinato ' + a, mm:30, destra:true, forte:true }, { nome:'Pari periodo ' + b, mm:31, destra:true },
    { nome:'Var. %', mm:19, destra:true }, { nome:'Ordine medio', mm:30, destra:true },
    { nome:'Netto medio di riga', mm:45, destra:true }, { nome:'Ultimo ordine', mm:31, destra:true },
  ], r.dati.map(c => [[c.ragione_sociale, [c.codice_cliente, c.provincia].filter(Boolean).join('  ·  ')], numeroIt(c.numero ?? 0),
    ordinatoIt(c.ordinato), ordinatoIt(c.precedente), variazione(c.ordinato, c.precedente, c.numero),
    numeroIt(c.medio, 2), prezzi(c), c.ultimo ? dateIt(c.ultimo) : '—']), 9)
  return doc.fineDocumento()
}
