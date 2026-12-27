import { strFromU8, unzipSync } from 'fflate'
import type { Regola } from './campagne'

export const campiExcel = {
  codice: 'Codice articolo',
  soglia: 'Da quantità',
  netto: 'Netto unitario €',
  extra: 'Extra (punti %)',
  tipo: 'Tipo promo',
  valore: 'Importo o punti secondo il tipo',
  listino: 'Listino €',
}
type Campo = keyof typeof campiExcel
export type Colonne = Record<Campo, string>
type Celle = Record<string, string>
type Riga = { n: number; celle: Celle }
export type Foglio = { intestazioni: Celle; righe: Riga[]; colonne: Colonne; modello: boolean }

const aliases: Record<Campo, string[]> = {
  codice: [
    'codice',
    'cod',
    'cod articolo',
    'cod art',
    'art',
    'articolo',
    'codice articolo',
    'codice art',
    'codice prodotto',
    'codice mandante',
    'sku',
    'item code',
  ],
  soglia: [
    'da quantita',
    'soglia',
    'soglia pezzi',
    'soglia pz',
    'soglia di quantita',
    'soglia quantita',
    'da qta',
    'da q ta',
    'qta',
    'q ta',
    'quantita',
    'pezzi',
    'da pezzi',
    'da pz',
    'qta min',
    'q ta min',
    'q ta minima',
    'quantita min',
    'soglia di pezzi',
    'qta minima',
    'quantita minima',
    'minimo pezzi',
    'min pz',
    'min qty',
  ],
  netto: [
    'netto',
    'netto unitario',
    'prezzo netto',
    'prezzo netto unitario',
    'netto promo',
    'prezzo promo',
    'prezzo promozionale',
    'prezzo netto promo',
    'prezzo promozione',
    'prezzo offerta',
    'net price',
  ],
  extra: ['extra', 'extra punti', 'extra sconto', 'sconto extra', 'sconto aggiuntivo', 'extra discount'],
  tipo: ['tipo promo', 'tipo', 'tipo promozione', 'modalita promo'],
  valore: ['valore', 'valore promo'],
  listino: ['listino', 'prezzo listino', 'prezzo di listino'],
}
const norm = (s: string) =>
  s
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
export function riconosci(intestazioni: Celle): Colonne {
  const colonne = {} as Colonne
  for (const k of Object.keys(aliases) as Campo[]) {
    const matches = Object.keys(intestazioni).filter((lettera) => {
      const nome = norm(intestazioni[lettera])
      return aliases[k].includes(nome) || (k === 'listino' && /^listino (20\d\d|2100)$/.test(nome))
    })
    colonne[k] = matches.length === 1 ? matches[0] : ''
  }
  return colonne
}

export function condizioni(righe: Riga[], colonne: Colonne): Regola[] {
  const fields = Object.values(colonne).filter(Boolean)
  if (new Set(fields).size !== fields.length) throw Error('Ogni colonna può avere un solo significato.')
  if (!colonne.codice) throw Error('Scegli la colonna dei codici.')
  if (colonne.valore && (!colonne.tipo || colonne.netto || colonne.extra))
    throw Error('Usa Tipo e Valore insieme oppure le colonne separate Netto ed Extra.')
  if (!colonne.valore && !colonne.netto && !colonne.extra)
    throw Error('Indica la colonna del netto, dello sconto extra o entrambe.')
  const out: Regola[] = []
  for (const { n, celle } of righe) {
    const get = (k: Campo) => celle[colonne[k]]?.trim() ?? ''
    const codice = get('codice'),
      tipo = get('tipo'),
      soglia = get('soglia')
    const netto = get('netto'),
      extra = get('extra'),
      valore = get('valore')
    // I dati di catalogo, listino compreso, non sono condizioni promozionali.
    if (!tipo && !soglia && !netto && !extra && !valore) continue
    const err = (msg: string) => Error(`Riga Excel ${n} · ${msg}`)
    if (!codice || codice.length > 120) throw err('Controlla il codice articolo.')
    if (netto && extra) throw err('Compila solo Netto oppure Extra.')
    if (!netto && !extra && !valore) throw err('Manca il prezzo netto o lo sconto extra.')
    const kind = norm(tipo)
    const dichiarato = aliases.netto.includes(kind) ? 'netto' : aliases.extra.includes(kind) ? 'extra' : null
    if ((tipo || valore) && !dichiarato) throw err('Indica il tipo promo, netto o extra.')
    const scelta = netto ? 'netto' : extra ? 'extra' : dichiarato
    if (!scelta || (dichiarato && scelta !== dichiarato))
      throw err('Il tipo promo non corrisponde alla colonna compilata.')
    const numero = (s: string, campo: 'soglia' | 'netto' | 'extra' | 'listino') => {
      const t = (campo === 'extra' ? s.replace(/%$/, '') : campo !== 'soglia' ? s.replace(/^€|€$/g, '') : s).trim()
      const v = Number(t.replace(',', '.'))
      if (!/^\d{1,7}([.,]\d{1,3})?$/.test(t) || v > 9999999 || (campo !== 'listino' && v <= 0))
        throw err(campiExcel[campo] + ' · usa un numero positivo fino a tre decimali, senza separatori delle migliaia.')
      if (campo === 'extra' && (v > 99.99 || Math.round(v * 100) / 100 !== v))
        throw err('Indica da 0,01 a 99,99 punti di sconto extra.')
      return v
    }
    out.push({
      codice,
      tipo: scelta,
      valore: numero(netto || extra || valore, scelta),
      soglia: soglia ? numero(soglia, 'soglia') : null,
      listino: get('listino') ? numero(get('listino'), 'listino') : null,
    })
    if (out.length > 500) throw err('Massimo 500 condizioni compilate per campagna.')
  }
  if (!out.length)
    throw Error('Nessuna promo compilata. Inserisci il netto o lo sconto extra sugli articoli interessati.')
  return out
}

const elementi = (doc: Document | Element, tag: string) => doc.getElementsByTagNameNS('*', tag)
function formati(doc: Document) {
  const percentuali = new Set(['9', '10'])
  const date = new Set(['14', '15', '16', '17', '18', '19', '20', '21', '22', '45', '46', '47'])
  const zeri = new Map<string, number>()
  for (const num of elementi(doc, 'numFmt')) {
    const code = (num.getAttribute('formatCode') ?? '').replace(/"[^"]*"|\\.|\[.*?\]/g, '')
    const id = num.getAttribute('numFmtId') ?? ''
    const maschera = num.getAttribute('formatCode') ?? ''
    if (/^0{2,120}$/.test(maschera)) zeri.set(id, maschera.length)
    if (code.includes('%')) percentuali.add(id)
    if (/[dmyhs]/i.test(code)) date.add(id)
  }
  const styles = elementi(doc, 'cellXfs')[0]
  return styles
    ? Array.from(elementi(styles, 'xf'), (xf) => {
        const id = xf.getAttribute('numFmtId') ?? ''
        if (percentuali.has(id)) return '%'
        if (date.has(id)) return 'data'
        return zeri.get(id)
      })
    : []
}

export async function leggiExcel(file: File, mandante: string): Promise<Foglio> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 10 * 1024 * 1024) throw Error('Scegli un file .xlsx fino a 10 MB.')
  let byte = 0,
    sheets = 0
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (/vbaProject|externalLinks/i.test(f.name)) throw Error('Rimuovi macro e collegamenti esterni.')
      if (/^xl\/worksheets\/[^/]+\.xml$/.test(f.name)) sheets++
      if (!['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml', 'xl/workbook.xml', 'xl/styles.xml'].includes(f.name))
        return false
      byte += f.originalSize
      if (byte > 48 * 1024 * 1024) throw Error('Foglio Excel troppo grande. Rimuovi le colonne inutilizzate.')
      return true
    },
  })
  if (sheets !== 1 || !files['xl/worksheets/sheet1.xml'] || !files['xl/workbook.xml'])
    throw Error('Usa un file con un solo foglio come nel modello.')
  const parse = (path: string) => {
    const s = strFromU8(files[path])
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('Formato Excel non supportato.')
    const doc = new DOMParser().parseFromString(s, 'application/xml')
    if (elementi(doc, 'parsererror').length) throw Error('File Excel non leggibile.')
    return doc
  }
  const book = parse('xl/workbook.xml')
  const origine = Array.from(elementi(book, 'definedName')).find((x) => x.getAttribute('name') === '_AP_Mandante')
  if (origine && origine.textContent !== '"' + mandante + '"') throw Error('Il modello appartiene a un’altra mandante.')
  const strings = files['xl/sharedStrings.xml']
    ? Array.from(elementi(parse('xl/sharedStrings.xml'), 'si'), (x) => x.textContent ?? '')
    : []
  const stili = files['xl/styles.xml'] ? formati(parse('xl/styles.xml')) : []
  const sheet = parse('xl/worksheets/sheet1.xml')
  if (elementi(sheet, 'f').length) throw Error('Sono presenti formule. Incolla solo i valori prima di importare.')
  const righe: Riga[] = []
  for (const row of elementi(sheet, 'row')) {
    const n = Number(row.getAttribute('r'))
    const celle: Celle = {}
    for (const cell of elementi(row, 'c')) {
      const t = cell.getAttribute('t')
      const v = elementi(cell, 'v')[0]?.textContent ?? ''
      let raw = t === 's' && v ? strings[Number(v)] : t === 'inlineStr' ? elementi(cell, 'is')[0]?.textContent : v
      if (raw == null && t === 's') throw Error(`Riga Excel ${n} · testo non leggibile.`)
      if (!raw?.trim()) continue
      const ref = /^([A-Z]{1,3})\d+$/.exec(cell.getAttribute('r') ?? '')
      if (!ref || t === 'e' || t === 'b') throw Error(`Riga Excel ${n} · controlla colonne e valori.`)
      if (!t || t === 'n') {
        const stile = stili[Number(cell.getAttribute('s'))]
        if (stile === '%') raw = Number((Number(raw) * 100).toFixed(8)) + '%'
        if (stile === 'data') raw = 'Data Excel'
        if (typeof stile === 'number' && /^\d+$/.test(raw)) raw = raw.padStart(stile, '0')
      }
      celle[ref[1]] = raw.trim()
    }
    if (Object.keys(celle).length) righe.push({ n, celle })
  }
  if (!righe.length) throw Error('Il foglio è vuoto.')
  const index = righe.slice(0, 20).findIndex((r) => {
    const c = riconosci(r.celle)
    return c.codice && (c.netto || c.extra || c.valore)
  })
  const start = index < 0 ? 0 : index
  const intestazioni = righe[start].celle
  const colonne = riconosci(intestazioni)
  const precedente = Object.values(intestazioni).map(norm).join('|') === 'codice|listino|tipo promo|soglia|valore'
  if (origine && (!colonne.codice || !colonne.tipo || !colonne.soglia || !colonne.netto || !colonne.extra))
    throw Error('Le intestazioni del modello sono cambiate. Ripristina le colonne originali.')
  return { intestazioni, righe: righe.slice(start + 1), colonne, modello: !!origine || precedente }
}
