import { jsPDF } from 'jspdf'
import type { Regola, Scheda } from './campagne'
import { dateIt, money } from './order-entry'
export function volantino(c: Scheda, mandante: string, cliente: string, righe = c.righe) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const fit = (s: string, w: number) => {
    if (pdf.getTextWidth(s) <= w) return s
    const lines = pdf.splitTextToSize(s, w - 4) as string[]
    return lines[0] + '…'
  }
  function page(n: number) {
    pdf.setFillColor(18, 45, 77)
    pdf.rect(0, 0, 210, 61, 'F')
    pdf.setFillColor(26, 179, 156)
    pdf.rect(0, 61, 210, 1.4, 'F')
    pdf.setTextColor(178, 229, 227)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    pdf.text(fit(mandante, 178), 15, 14)
    pdf.setTextColor(255)
    pdf.setFontSize(22)
    pdf.text(fit(c.nome, 178), 15, 29)
    pdf.setFontSize(11)
    pdf.setFont('helvetica', 'normal')
    pdf.text(fit(cliente ? 'Offerta per ' + cliente : 'Promozione commerciale', 177), 15, 40)
    pdf.text('Validità dal ' + dateIt(c.dal) + ' al ' + dateIt(c.al), 15, 51)
    pdf.setFontSize(9)
    pdf.setTextColor(65, 87, 111)
    pdf.text('ARTICOLO', 15, 75)
    pdf.text('QUANTITÀ', 121, 75)
    pdf.text('PROMO', 195, 75, { align: 'right' })
    pdf.setFontSize(8.5)
    pdf.text(
      'Prezzi unitari IVA esclusa. Extra in punti percentuali sul listino, in aggiunta allo sconto di riga.',
      15,
      271,
    )
    pdf.text('Soglie per singola riga. Restano valide le condizioni prioritarie e i minimi di acquisto.', 15, 277)
    pdf.text(n + ' / ' + Math.ceil(righe.length / 10), 195, 286, { align: 'right' })
    if (c.stato !== 'attiva') {
      pdf.setTextColor(173, 57, 38)
      pdf.text('BOZZA DI COLLAUDO', 15, 286)
    }
  }
  righe.forEach((r, i) => {
    if (i % 10 === 0) {
      if (i) pdf.addPage()
      page(1 + i / 10)
    }
    const y = 80 + (i % 10) * 18
    if (i % 2 === 0) {
      pdf.setFillColor(242, 247, 251)
      pdf.rect(12, y, 186, 18, 'F')
    }
    pdf.setTextColor(20, 46, 74)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(10)
    pdf.text(fit(r.codice, 100), 15, y + 7)
    pdf.setFontSize(9)
    pdf.setFont('helvetica', 'normal')
    pdf.text(fit(r.descrizione, 100), 15, y + 13)
    pdf.text(fit(r.soglia ? 'Da ' + r.soglia.toLocaleString('it-IT') + ' ' + r.um : 'Libera', 36), 121, y + 10)
    pdf.setTextColor(5, 111, 100)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(11)
    pdf.text(r.tipo === 'netto' ? money(r.valore, 3) : 'Extra ' + r.valore.toLocaleString('it-IT') + '%', 195, y + 10, {
      align: 'right',
    })
  })
  return pdf
}

export function daTesto(s: string): Regola[] {
  const rows: Regola[] = []
  for (const line of s.split(/\r?\n/)) {
    const m = line.trim().match(/^(?:cod(?:ice)?[.:\s]+)?([a-z0-9][a-z0-9._/-]{1,60})\s+(.+)$/i)
    if (!m || /^(?:totale|listino|prezzo|promo|validit[aà]|sconto|extra|pagina|euro|netto|IVA)$/i.test(m[1])) continue
    const prezzi = [
      ...m[2].matchAll(
        /(?:€\s*(\d{1,7}(?:[.,]\d{1,3})?)|(\d{1,7}(?:[.,]\d{1,3})?)\s*(?:€|eur\b)|extra\s+(\d{1,2}(?:[.,]\d{1,2})?)\s*%)/gi,
      ),
    ]
    if (prezzi.length !== 1) continue
    const prezzo = prezzi[0],
      soglia = m[2].match(/\bda\s+(\d{1,7}(?:[.,]\d{1,3})?)/i)
    rows.push({
      codice: m[1],
      tipo: prezzo[3] ? 'extra' : 'netto',
      valore: Number((prezzo[1] || prezzo[2] || prezzo[3]).replace(',', '.')),
      listino: null,
      soglia: soglia ? Number(soglia[1].replace(',', '.')) : null,
    })
  }
  return rows
}
