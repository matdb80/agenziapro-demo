import type { BozzaSalvata } from './bozze'
import { dateIt, priceSource } from './order-entry'
import { denaro, inchiostro, ModuloAgenda, numeroIt, rosa, rubino } from './pdf-agenda'
import { scontoRigaStorica, type RigaStorica } from './storico'

export const riepilogoConsentito = (b: BozzaSalvata) =>
  b.calcolo.minime_rispettate && b.calcolo.imponibile > 0 && b.calcolo.righe.every(r => r.netto > 0)

const colonne = [
  { nome: 'Articolo e descrizione', mm: 68, forte: true },
  { nome: 'Quantità', mm: 23, destra: true },
  { nome: 'Listino', mm: 21, destra: true },
  { nome: 'Condizioni', mm: 25 },
  { nome: 'Netto unit.', mm: 21, destra: true },
  { nome: 'Importo', mm: 24, destra: true, forte: true },
]

function totali(doc: ModuloAgenda, valori: [string, string][]) {
  const h = valori.length * 7 + 7
  doc.spazio(h)
  const x = doc.destra - 91
  doc.rett(x, doc.y, 91, h, rosa)
  valori.forEach(([label, valore], i) => {
    const finale = i === valori.length - 1
    const y = doc.y + i * 7 + (finale ? 8.5 : 6.5)
    if (finale && i) doc.rett(x + 4, y - 5.5, 83, 0.25, '#e1c4d2')
    const colore = finale ? rubino : inchiostro
    doc.testo(label, x + 4, y, finale ? 10 : 9, finale, colore)
    doc.testo(valore, doc.destra - 4, y, finale ? 12 : 9, finale, colore, true, 47)
  })
  doc.y += h + 4
}

// Browser e riepilogo preparato sul server usano la stessa revisione già calcolata.
// Campi espliciti: allegati e note private non entrano nella copia per il cliente.
export function pdfBozza(b: BozzaSalvata, mandante: string, cliente = false) {
  const c = b.calcolo, d = b.dati, cl = c.cliente
  if (cliente && !riepilogoConsentito(b)) throw Error('Verifica i prezzi e le quantità minime della bozza.')
  const ref = 'B-' + b.numero + '  /  Rev. ' + b.revisione
  const doc = new ModuloAgenda({
    titolo: cliente ? 'RIEPILOGO ORDINE RACCOLTO' : 'BOZZA DI COLLAUDO',
    sezione: cliente ? 'AGENDA   /   COPIA CLIENTE' : 'AGENDA   /   USO INTERNO',
    riferimento: ref, data: dateIt(d.data_ordine),
    piede: cliente ? 'In attesa di accettazione della mandante  ·  ' + ref : 'COLLAUDO  ·  Non valido come ordine definitivo  ·  ' + ref,
  })
  doc.coppia(['Cliente  /  ' + cl.codice, cl.nome], ['Mandante', mandante], true)
  doc.coppia(['Indirizzo cliente', [cl.indirizzo, [cl.cap, cl.citta, cl.provincia].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
    ['Pagamento', cl.pagamento])
  doc.coppia(['Riferimento', d.riferimento], ['Tipo ordine', d.tipo_ordine])
  const data = d.data_consegna && (!cliente || d.data_consegna_cliente) ? dateIt(d.data_consegna) : ''
  doc.coppia([data ? 'Consegna indicativa' : 'Consegna', [data, d.consegna].filter(Boolean).join('\n')],
    ['Listino', d.anno_listino + '  ·  EUR'])
  doc.coppia(['Destinatario', d.destinatario], ['Destinazione', d.indirizzo_destinazione])
  doc.y += 2
  doc.tabella(colonne, c.righe.map(r => [
    [r.codice, r.descrizione, ...(!cliente ? [priceSource(r.fonte)] : []),
      ...(r.sotto_minima ? ['Minimo ' + numeroIt(r.minima, 0, 3) + ' ' + r.um] : [])],
    numeroIt(r.quantita, 0, 3) + ' ' + r.um, numeroIt(r.listino, 3, 6),
    r.sconto.replace(/(\d)\.(\d)/g, '$1,$2') || '—', numeroIt(r.netto, 3, 6), numeroIt(r.importo, 2),
  ]), 8.5, cliente ? 47 : 38)
  totali(doc, [['Somma righe', denaro(c.lordo, 'EUR')], ['Sconto di testata', numeroIt(c.sconto_testata, 0, 3) + '%'],
    ['Imponibile', denaro(c.imponibile, 'EUR')]])
  if (!c.minime_rispettate) doc.paragrafo('Quantità minime non rispettate. Bozza non pronta per l’inoltro.', rubino)
  if (!cliente && d.note?.trim()) {
    doc.spazio(8 + Math.min(50, doc.righe(d.note, doc.larghezza, 9).length * 9 * 0.47))
    doc.sezione('Note interne')
    doc.paragrafo(d.note, inchiostro, 9)
  }
  if (cliente) doc.paragrafo('Importi in euro, IVA esclusa. Verificare articoli, quantità e destinazione. L’ordine è soggetto all’accettazione della mandante.')
  return doc.fineDocumento()
}

type OrdineArchivio = {
  numero: string; codice_cliente: string; ragione_sociale: string | null; valuta: string
  imponibile: string; data_ordine?: string; stato?: string
}

export function pdfStorico(d: OrdineArchivio, mandante: string, righe: RigaStorica[]) {
  if (!d.data_ordine || !righe.length) throw Error('Dati insufficienti per il documento storico.')
  const doc = new ModuloAgenda({
    titolo: 'ORDINE IN ARCHIVIO', sezione: 'AGENDA   /   STORICO ORDINI', riferimento: 'N. ' + d.numero,
    data: dateIt(d.data_ordine), piede: 'Copia di consultazione  ·  Valori del documento archiviato  ·  N. ' + d.numero,
  })
  doc.coppia(['Cliente' + (d.codice_cliente ? '  /  ' + d.codice_cliente : ''), d.ragione_sociale || '—'], ['Mandante', mandante], true)
  doc.coppia(['Stato in archivio', d.stato === 'storico_non_classificato' ? 'Storico da verificare' : (d.stato ?? '').replaceAll('_', ' ')],
    ['Valuta', d.valuta])
  doc.y += 2
  doc.tabella(colonne, righe.map(r => [
    [r.codice_snapshot, r.descrizione_snapshot], numeroIt(r.quantita, 0, 6) + ' ' + r.um,
    numeroIt(r.listino_unitario, 3, 6), scontoRigaStorica(r), numeroIt(r.netto_unitario, 3, 6), numeroIt(r.importo, 2),
  ]), 8.5, 32)
  totali(doc, [['Imponibile', denaro(d.imponibile, d.valuta)]])
  doc.paragrafo('Valori e imponibile provengono dall’archivio. Gli eventuali sconti indicati come calcolati esprimono la differenza tra listino e netto unitario.')
  return doc.fineDocumento()
}
