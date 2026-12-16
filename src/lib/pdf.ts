import { jsPDF } from 'jspdf'
import type { Agenzia, Cliente, Ditta, Ordine } from '@/types'
import { fmtData, fmtValuta } from './format'

const BLU: [number, number, number] = [37, 99, 235]
const AMBRA: [number, number, number] = [245, 158, 11]
const TESTO: [number, number, number] = [15, 23, 42]

export function creaPdfOrdine(ordine: Ordine, ditta: Ditta, cliente: Cliente, agenzia: Agenzia): jsPDF {
  const doc = new jsPDF()
  const lx = 14
  const rx = 196
  const bottom = 273
  let y = 18
  const wrap = (testo: string, larghezza: number): string[] => doc.splitTextToSize(testo || '—', larghezza)
  const testoSuRighe = (testo: string, x: number, larghezza: number, passo = 4) => {
    const righe = wrap(testo, larghezza)
    doc.text(righe, x, y, { lineHeightFactor: passo / (doc.getFontSize() * 25.4 / 72) })
    y += righe.length * passo
  }

  // === Logo agenzia (se presente) ===
  if (agenzia.logo) {
    try {
      const { width, height } = doc.getImageProperties(agenzia.logo)
      const scala = Math.min(42 / width, 18 / height)
      doc.addImage(agenzia.logo, 'AUTO', lx, y - 4, width * scala, height * scala)
      y += height * scala + 2
    } catch {
      // Se il formato non è supportato da jsPDF, salta silenziosamente
    }
  }

  // === Intestazione agenzia (mittente) ===
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...BLU)
  testoSuRighe(agenzia.ragioneSociale, lx, rx - lx, 5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...TESTO)
  testoSuRighe(`${agenzia.via}, ${agenzia.cap} ${agenzia.citta} (${agenzia.provincia})`, lx, rx - lx)
  testoSuRighe(`P.IVA / C.F. ${agenzia.partitaIva}  -  REA ${agenzia.rea}  -  Cap. soc. ${agenzia.capitaleSociale}`, lx, rx - lx)
  testoSuRighe(`Tel. ${agenzia.telefono}  -  Email ${agenzia.email}  -  PEC ${agenzia.pec}`, lx, rx - lx)
  testoSuRighe(`Rappresentante: ${agenzia.rappresentante} (${agenzia.ruoloRappresentante})`, lx, rx - lx)
  y += 2
  doc.setDrawColor(...AMBRA)
  doc.setLineWidth(0.5)
  doc.line(lx, y, 196, y)
  y += 8

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.setTextColor(...BLU)
  doc.text('Ordine cliente', lx, y)
  y += 8

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...TESTO)

  doc.setFont('helvetica', 'bold')
  doc.text('Alla ditta mandante:', lx, y)
  doc.setFont('helvetica', 'normal')
  testoSuRighe(`${ditta.ragioneSociale} - ${ditta.via}, ${ditta.cap} ${ditta.citta} (${ditta.provincia})`, lx + 40, rx - lx - 40, 4.5)
  y += 1.5
  doc.setFont('helvetica', 'bold')
  doc.text('Numero ordine:', lx, y)
  doc.setFont('helvetica', 'normal')
  doc.text(ordine.numero, lx + 40, y)
  doc.setFont('helvetica', 'bold')
  doc.text('Data:', 120, y)
  doc.setFont('helvetica', 'normal')
  doc.text(fmtData(ordine.data), 135, y)
  y += 6
  doc.setFont('helvetica', 'bold')
  doc.text('Cliente:', lx, y)
  doc.setFont('helvetica', 'normal')
  testoSuRighe(`${cliente.ragioneSociale} - ${cliente.via}, ${cliente.cap} ${cliente.citta} (${cliente.provincia})`, lx + 40, rx - lx - 40, 4.5)
  y += 1.5
  doc.setFont('helvetica', 'bold')
  doc.text('Riferimento:', lx, y)
  doc.setFont('helvetica', 'normal')
  testoSuRighe(ordine.riferimento || '—', lx + 40, rx - lx - 40, 4.5)
  y += 1.5
  doc.setFont('helvetica', 'bold')
  doc.text('Pagamento:', lx, y)
  doc.setFont('helvetica', 'normal')
  testoSuRighe(cliente.pagamento || ditta.pagamento || '—', lx + 40, rx - lx - 40, 4.5)
  y += 4

  // Tabella righe — colonne con larghezze fisse (mm)
  const W = [24, 55, 13, 22, 24, 22, 22] // Totale 182 mm
  let cx = lx
  const X = W.map((w) => { const pos = cx; cx += w; return pos })

  const numerica = (i: number) => [2, 3, 5, 6].includes(i)
  const colonnaX = (i: number) => X[i] + (numerica(i) ? W[i] - 1.5 : 1.5)
  const intestazioneTabella = () => {
    doc.setFillColor(...BLU)
    doc.rect(lx, y, rx - lx, 7, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(8.5)
    doc.setFont('helvetica', 'bold')
    ;['Codice', 'Descrizione', 'Q.tà', 'Listino', 'Sconto', 'Netto', 'Importo'].forEach((label, i) => {
      doc.text(label, colonnaX(i), y + 4.6, { align: numerica(i) ? 'right' : 'left' })
    })
    y += 7
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...TESTO)
  }
  const nuovaPagina = (tabella: boolean) => {
    doc.addPage()
    y = 16
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...BLU)
    testoSuRighe(`Ordine ${ordine.numero} - ${cliente.ragioneSociale}`, lx, rx - lx, 5)
    y += 4
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...TESTO)
    if (tabella) intestazioneTabella()
  }
  if (y + 15 > bottom) nuovaPagina(false)
  intestazioneTabella()

  ordine.righe.forEach((r, i) => {
    doc.setFontSize(8.5)
    const celle = [r.codiceArticolo, r.descrizione, String(r.quantita), fmtValuta(r.prezzoListino), r.scontoEtichetta, fmtValuta(r.prezzoNetto), fmtValuta(r.importo)]
      .map((valore, j) => wrap(valore, W[j] - 3))
    const linee = Math.max(...celle.map((c) => c.length))
    const passo = 3.7
    const altezza = linee * passo + 3
    if (y + altezza > bottom && altezza <= 230) nuovaPagina(true)
    let offset = 0
    while (offset < linee) {
      const capienza = Math.floor((bottom - y - 3) / passo)
      if (capienza <= 0) { nuovaPagina(true); continue }
      const n = Math.min(linee - offset, capienza)
      const h = n * passo + 3
      if (i % 2 === 0) {
        doc.setFillColor(248, 250, 252)
        doc.rect(lx, y, rx - lx, h, 'F')
      }
      celle.forEach((righe, j) => {
        righe.slice(offset, offset + n).forEach((riga, k) => {
          doc.text(riga, colonnaX(j), y + 4 + k * passo, { align: numerica(j) ? 'right' : 'left' })
        })
      })
      y += h
      offset += n
      if (offset < linee) nuovaPagina(true)
    }
  })
  // Mantiene l'intero riepilogo dei totali sulla stessa pagina, lontano dal footer.
  if (y + 12 + (ordine.scontoTestataPct > 0 ? 5 : 4) * 6 > bottom) nuovaPagina(false)
  y += 2
  doc.setDrawColor(226, 232, 240)
  doc.setLineWidth(0.3)
  doc.line(lx, y, 196, y)
  y += 8

  doc.setFontSize(10)
  const tx = 110
  const tv = rx - 1.5
  const rigaTot = (etichetta: string, valore: string, grassetto = false) => {
    doc.setFont('helvetica', grassetto ? 'bold' : 'normal')
    doc.text(etichetta, tx, y)
    doc.text(valore, tv, y, { align: 'right' })
    y += 6
  }
  rigaTot('Imponibile (lordo):', fmtValuta(ordine.imponibileLordo))
  if (ordine.scontoTestataPct > 0) rigaTot(`Sconto di testata ${ordine.scontoTestataPct}%:`, `- ${fmtValuta(ordine.imponibileLordo - ordine.imponibile)}`)
  rigaTot('Imponibile netto:', fmtValuta(ordine.imponibile))
  rigaTot('IVA 22%:', fmtValuta(ordine.iva))
  doc.setTextColor(...BLU)
  rigaTot('TOTALE ORDINE:', fmtValuta(ordine.totale), true)

  const pagine = doc.getNumberOfPages()
  for (let p = 1; p <= pagine; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(100, 116, 139)
    doc.text(`AgenziaPro - documento generato il ${fmtData(new Date().toISOString())}`, lx, 286)
    doc.text(`Pagina ${p} di ${pagine}`, rx, 286, { align: 'right' })
  }
  return doc
}

export function generaPdfOrdine(ordine: Ordine, ditta: Ditta, cliente: Cliente, agenzia: Agenzia): void {
  creaPdfOrdine(ordine, ditta, cliente, agenzia).save(`Ordine_${ordine.numero}.pdf`)
}
