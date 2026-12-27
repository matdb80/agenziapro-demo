import { strToU8, zipSync } from 'fflate'
import type { RigaLetta } from './campagne'
import type { RequestApp } from './documenti'
import type { Mandante } from './mandanti'

type Articolo = Pick<RigaLetta, 'codice' | 'descrizione' | 'listino'>
type Ditta = Pick<Mandante, 'id' | 'nome'>
type Cella = string | number | null
const headers = (anno: number) => [
  'Codice',
  'Descrizione',
  `Listino ${anno} €`,
  'Tipo promo',
  'Da quantità',
  'Netto unitario €',
  'Extra (punti %)',
]
const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
const xml = (s: string) => strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s)
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const escapeXml = (s: string) =>
  s
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

function row(n: number, values: Cella[]) {
  const cells = values.map((v, j) => {
    const ref = String.fromCharCode(65 + j) + n
    const style = n === 1 ? (j >= 3 ? 3 : 2) : [1, 0, 7, 4, 4, 5, 6][j]
    const tag = `<c r="${ref}" s="${style}"`
    if (v === null) return tag + '/>'
    return typeof v === 'number'
      ? `${tag}><v>${v}</v></c>`
      : `${tag} t="inlineStr"><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`
  })
  return `<row r="${n}" ht="${n === 1 ? 26 : 18}" customHeight="1">${cells.join('')}</row>`
}

function styles() {
  const fills = ['163C67', '096D60', 'F0FAF7'].map(
    (color) =>
      `<fill><patternFill patternType="solid"><fgColor rgb="FF${color}"/><bgColor indexed="64"/></patternFill></fill>`,
  )
  const formats = [
    [0, 0, 0],
    [49, 0, 0],
    [0, 2, 1],
    [0, 3, 1],
    [0, 4, 0],
    [164, 4, 0],
    [165, 4, 0],
    [164, 0, 0],
  ]
  const xfs = formats.map(
    ([num, fill, font]) =>
      `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>`,
  )
  return xml(`<styleSheet xmlns="${ns}">
    <numFmts count="2"><numFmt numFmtId="164" formatCode="0.00#&quot; €&quot;"/><numFmt numFmtId="165" formatCode="0.00&quot; pt&quot;"/></numFmts>
    <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
    <fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.join('')}</fills>
    <borders count="1"><border/></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`)
}

function foglio(rows: string[]) {
  const end = Math.min(1048576, rows.length + 500)
  const widths = [25, 43, 21, 19, 19, 23, 22]
  const cols = widths.map(
    (w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"${j === 0 ? ' style="1"' : ''}/>`,
  )
  return xml(`<worksheet xmlns="${ns}">
    <sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>
    <cols>${cols.join('')}</cols><sheetData>${rows.join('')}</sheetData>
    <autoFilter ref="A1:G${rows.length}"/>
    <dataValidations count="4">
      <dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="Tipo facoltativo" prompt="Basta compilare Netto oppure Extra. Lascia in bianco le righe fuori promo." sqref="D2:D${end}"><formula1>"netto,extra"</formula1></dataValidation>
      <dataValidation type="decimal" operator="greaterThan" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="Quantità minima inclusa" prompt="Esempio per i pezzi: 20 significa da 20 in su. Vuota per ogni quantità." sqref="E2:E${end}"><formula1>0</formula1></dataValidation>
      <dataValidation type="decimal" operator="greaterThan" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="Prezzo netto unitario" prompt="Scrivi 7,30 per 7,30 € a unità. Lascia vuota la colonna Extra." sqref="F2:F${end}"><formula1>0</formula1></dataValidation>
      <dataValidation type="decimal" operator="between" allowBlank="1" showInputMessage="1" showErrorMessage="1" promptTitle="Punti di sconto aggiuntivi" prompt="Scrivi 5 per passare dal 30% al 35%. Lascia vuota la colonna Netto." sqref="G2:G${end}"><formula1>0.01</formula1><formula2>99.99</formula2></dataValidation>
    </dataValidations></worksheet>`)
}

export function creaExcel(mandante: string, articoli: (Articolo | RigaLetta)[], anno: number) {
  if (!articoli.length) throw Error('Nessun articolo nel catalogo della mandante.')
  if (articoli.length >= 1048576) throw Error('Il catalogo supera la capienza del foglio Excel.')
  const rows = [row(1, headers(anno))]
  articoli.forEach((a, i) => {
    const values: Cella[] = [a.codice, a.descrizione, a.listino]
    if ('tipo' in a) {
      values.push(a.tipo, a.soglia, a.tipo === 'netto' ? a.valore : null, a.tipo === 'extra' ? a.valore : null)
    } else values.push(null, null, null, null)
    rows.push(row(i + 2, values))
  })
  const links = 'http://schemas.openxmlformats.org/package/2006/relationships'
  return zipSync(
    {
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
          '"><sheets><sheet name="Promo" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_AP_Mandante" hidden="1">"' +
          escapeXml(mandante) +
          '"</definedName></definedNames></workbook>',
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
      'xl/styles.xml': styles(),
      'xl/worksheets/sheet1.xml': foglio(rows),
    },
    { level: 4 },
  )
}

function scarica(bytes: Uint8Array, nome: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: types + 'sheet' }))
  link.download = nome + '.xlsx'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function esportaPromo(m: Ditta, righe: RigaLetta[], anno: number) {
  scarica(creaExcel(m.id, righe, anno), 'Articoli-promo')
}

export async function scaricaModello(request: RequestApp, m: Ditta, anno: number) {
  if (!Number.isInteger(anno) || anno < 2000 || anno > 2100) throw Error('Controlla l’anno di listino.')
  const catalogo = await request<{ anno: number; dati: Articolo[] }>(
    '/api/campagne?mandante=' + encodeURIComponent(m.id) + '&catalogo=1&anno=' + anno,
  )
  if (catalogo.anno !== anno) throw Error('Listino non disponibile per l’anno indicato. Riprova il download.')
  const dati = catalogo.dati
  const nome = m.nome.replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 80)
  scarica(creaExcel(m.id, dati, anno), `Modello-promo-${nome}-${anno}`)
  const assenti = dati.filter((a) => a.listino === null).length
  return (
    `Listino ${anno} · ${dati.length.toLocaleString('it-IT')} articoli di ${m.nome}` +
    (assenti ? ` · Prezzo mancante per ${assenti.toLocaleString('it-IT')} codici. Verifica l’anno di listino.` : '')
  )
}
