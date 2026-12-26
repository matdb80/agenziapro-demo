import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate'
import type { Regola } from './campagne'
const headers = ['Codice', 'Listino', 'Tipo promo', 'Soglia', 'Valore']
const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s)
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function modello(righe: Regola[] = []) {
  const table = [headers, ...righe.map((r) => [r.codice, r.listino, r.tipo, r.soglia, r.valore])]
  const rows = table
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((v, j) => {
            const at = ' r="' + String.fromCharCode(65 + j) + (i + 1) + '"'
            if (v === null) return ''
            return typeof v === 'number'
              ? '<c' + at + '><v>' + v + '</v></c>'
              : '<c' +
                  at +
                  ' s="' +
                  (!i ? 2 : j === 0 ? 1 : 0) +
                  '" t="inlineStr"><is><t>' +
                  escapeXml(v) +
                  '</t></is></c>'
          })
          .join('') +
        '</row>',
    )
    .join('')
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
  const links = 'http://schemas.openxmlformats.org/package/2006/relationships'
  const bytes = zipSync({
    '[Content_Types].xml': xml(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
        types +
        'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' +
        types +
        'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' +
        types +
        'styles+xml"/></Types>',
    ),
    '_rels/.rels': xml(
      '<Relationships xmlns="' +
        links +
        '"><Relationship Id="rId1" Type="' +
        rel +
        '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    ),
    'xl/workbook.xml': xml(
      '<workbook xmlns="' +
        ns +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Promo" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': xml(
      '<Relationships xmlns="' +
        links +
        '"><Relationship Id="rId1" Type="' +
        rel +
        '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' +
        rel +
        '/styles" Target="styles.xml"/></Relationships>',
    ),
    'xl/styles.xml': xml(
      '<styleSheet xmlns="' +
        ns +
        '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF163C67"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    ),
    'xl/worksheets/sheet1.xml': xml(
      '<worksheet xmlns="' +
        ns +
        '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="27" style="1" customWidth="1"/><col min="2" max="5" width="18" customWidth="1"/></cols><sheetData>' +
        rows +
        '</sheetData><dataValidations count="1"><dataValidation type="list" showErrorMessage="1" sqref="C2:C501"><formula1>"netto,extra"</formula1></dataValidation></dataValidations></worksheet>',
    ),
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: types + 'sheet' }))
  link.download = righe.length ? 'Articoli-promo.xlsx' : 'Modello-promo.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
export async function leggiExcel(file: File): Promise<Regola[]> {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5242880) throw Error('Scegli un file .xlsx fino a 5 MB.')
  let byte = 0,
    sheets = 0
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => {
      if (/vbaProject|externalLinks/i.test(f.name)) throw Error('Rimuovi macro e collegamenti esterni.')
      if (/^xl\/worksheets\/sheet\d+\.xml$/.test(f.name)) sheets++
      if (!['xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml'].includes(f.name)) return false
      byte += f.originalSize
      if (byte > 8388608) throw Error('Foglio troppo grande. Usa il modello fino a 500 righe.')
      return true
    },
  })
  if (sheets !== 1 || !files['xl/worksheets/sheet1.xml'])
    throw Error('Usa un file con un solo foglio come nel modello.')
  const parse = (path: string) => {
    const s = strFromU8(files[path])
    if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('Formato Excel non supportato.')
    const doc = new DOMParser().parseFromString(s, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('File Excel non leggibile.')
    return doc
  }
  const strings = files['xl/sharedStrings.xml']
    ? Array.from(parse('xl/sharedStrings.xml').querySelectorAll('si'), (x) => x.textContent ?? '')
    : []
  const sheet = parse('xl/worksheets/sheet1.xml')
  if (sheet.querySelector('f')) throw Error('Sono presenti formule. Incolla solo i valori prima di importare.')
  const out: Regola[] = []
  let header = false
  for (const row of sheet.querySelectorAll('row')) {
    const cols = ['', '', '', '', '']
    const error = (s: string) => Error('Riga Excel ' + row.getAttribute('r') + ' · ' + s)
    for (const cell of row.querySelectorAll('c')) {
      const ref = cell.getAttribute('r') ?? '',
        t = cell.getAttribute('t')
      const v = cell.querySelector('v')?.textContent ?? ''
      const raw = t === 's' ? strings[Number(v)] : t === 'inlineStr' ? cell.querySelector('is')?.textContent : v
      if (!raw?.trim()) continue
      if (!/^[A-E][0-9]+$/.test(ref) || t === 'e' || t === 'b') throw error('Controlla colonne e valori.')
      cols[ref.charCodeAt(0) - 65] = raw.trim()
    }
    if (cols.every((x) => !x)) continue
    if (!header) {
      if (!headers.every((s, j) => s.toLowerCase() === cols[j].toLowerCase()))
        throw error('Intestazioni previste · ' + headers.join(', '))
      header = true
      continue
    }
    const [codice, listino, tipo, soglia, valore] = cols
    const num = (s: string) => {
      if (!/^\d{1,7}([.,]\d{1,3})?$/.test(s) || Number(s.replace(',', '.')) <= 0)
        throw error('Numero non valido. Usa fino a 3 decimali, senza separatori delle migliaia.')
      return Number(s.replace(',', '.'))
    }
    const kind = tipo.toLowerCase()
    if (!codice || !['netto', 'extra'].includes(kind)) throw error('Indica codice e tipo promo (netto o extra).')
    out.push({
      codice,
      tipo: kind === 'netto' ? 'netto' : 'extra',
      soglia: soglia ? num(soglia) : null,
      listino: listino ? num(listino) : null,
      valore: num(valore),
    })
  }
  if (!out.length || out.length > 500) throw Error('Servono da 1 a 500 righe di articoli.')
  return out
}
