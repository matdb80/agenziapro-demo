import { jsPDF } from 'jspdf'
import { marchioAgenda } from './marchio-agenda'

export const inchiostro = '#251f2a'
export const secondario = '#585565'
export const rubino = '#8a204c'
export const rosa = '#f9eff3'
const bordo = '#e3dfe4'
export type Valore = number | string | null
export const numeroIt = (n: Valore, min = 0, max = min) =>
  n == null || n === '' || !Number.isFinite(Number(n)) ? '—' :
    Number(n).toLocaleString('it-IT', { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: true })
export const denaro = (n: Valore, valuta: string) =>
  n == null ? '—' : numeroIt(n, 2) + ' ' + (valuta === 'EUR' ? '€' : valuta)
export const nomeFile = (testo: string) => testo.replace(/[^\p{L}\p{N}._-]+/gu, '-').slice(0, 75) || 'documento'

type Testata = { titolo: string; sezione: string; riferimento: string; data: string; piede: string; orizzontale?: boolean }
type Colonna = { nome: string; mm: number; destra?: boolean; forte?: boolean }
type Cella = string | string[]
const pulisci = (s: string) => s.replace(/[\u00a0\u202f\t]/g, ' ').replace(/[\u2010-\u2012\u2212]/g, '-').replace(/\r/g, '')

// Le dimensioni sono in mm. Intestazione e piè di pagina sono riservati su ogni foglio.
export class ModuloAgenda {
  readonly pdf: jsPDF
  readonly larghezza: number
  readonly fine: number
  readonly destra: number
  readonly sx = 14
  readonly inizio = 40
  readonly testata: Testata
  y = 40

  constructor(t: Testata) {
    this.testata = t
    this.pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: t.orizzontale ? 'landscape' : 'portrait', precision: 3 })
    this.larghezza = Math.round(this.pdf.internal.pageSize.getWidth()) - 28
    this.destra = this.sx + this.larghezza
    this.fine = Math.round(this.pdf.internal.pageSize.getHeight()) - 20
    this.pdf.setProperties({ title: t.titolo + ' - ' + t.riferimento, author: 'Agenda', subject: t.sezione })
    this.intestazione()
  }

  rett(x: number, y: number, w: number, h: number, colore: string) {
    this.pdf.setFillColor(colore).rect(x, y, w, h, 'F')
  }

  stile(pt: number, bold = false, colore = inchiostro) {
    this.pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(pt).setTextColor(colore)
  }

  testo(s: string, x: number, y: number, pt = 9, bold = false, colore = inchiostro, dx = false, max = 0) {
    const valore = pulisci(s)
    this.stile(pt, bold, colore)
    const w = this.pdf.getTextWidth(valore)
    if (max && w > max) this.pdf.setFontSize(pt * max / w)
    this.pdf.text(valore, x, y, { align: dx ? 'right' : 'left' })
  }

  righe(s: string, mm: number, pt = 9, bold = false): string[] {
    this.stile(pt, bold)
    return this.pdf.splitTextToSize(pulisci(s), mm - 0.6)
  }

  private intestazione() {
    const t = this.testata
    this.pdf.addImage(marchioAgenda, 'WEBP', 14, 9, 21, 21, 'agenda')
    this.testo(t.sezione, 40, 14, 8, true, rubino)
    this.testo(t.titolo, 40, 23, 16, true, inchiostro, false, this.larghezza - 84)
    this.testo(t.riferimento, this.destra, 17, 12, true, rubino, true, 55)
    this.testo(t.data, this.destra, 24, 9, false, secondario, true, 55)
    this.rett(14, 34, this.larghezza, 0.32, bordo)
    this.rett(14, 34, 21, 0.8, rubino)
    this.y = this.inizio
  }

  nuovaPagina() {
    this.pdf.addPage()
    this.intestazione()
  }

  spazio(h: number) {
    if (this.y + h > this.fine) this.nuovaPagina()
  }

  sezione(titolo: string) {
    this.spazio(19)
    this.testo(titolo, 14, this.y + 4, 11, true)
    this.y += 8
  }

  paragrafo(testo: string, colore = secondario, pt = 8.5) {
    const righe = this.righe(testo, this.larghezza, pt)
    const passo = pt * 0.47
    if (righe.length * passo < 50) this.spazio(righe.length * passo)
    for (const r of righe) {
      this.spazio(passo)
      this.testo(r, 14, this.y + passo * 0.75, pt, false, colore)
      this.y += passo
    }
    this.y += 2
  }

  // Due blocchi testuali, di altezza variabile, mantengono gli indirizzi interi.
  coppia(a: [string, string], b: [string, string], grande = false) {
    if (!a[1] && !b[1]) return
    const w = (this.larghezza - 8) / 2
    const pt = grande ? 11 : 9
    const passo = grande ? 4.9 : 4.2
    const dati = [a, b].map(([label, valore]) => ({ label, righe: this.righe(valore || '—', w, pt, grande) }))
    const h = Math.max(...dati.map(d => d.righe.length)) * passo + 8
    this.spazio(h)
    dati.forEach(({label, righe}, i) => {
      const x = this.sx + (w + 8) * i
      this.testo(label.toUpperCase(), x, this.y + 3, 7.5, true, rubino)
      righe.forEach((s, j) => this.testo(s, x, this.y + 4 + passo * (j + 1), pt, grande, inchiostro, false, w))
    })
    this.y += h
  }

  // Non si separano le righe ordinarie. Solo una descrizione più lunga di
  // un'intera pagina può continuare su un altro foglio, senza duplicare i valori.
  tabella(colonne: Colonna[], dati: Cella[][], pt = 8.5, riserva = 0) {
    if (!dati.length) return
    let x = this.sx
    const cols = colonne.map(c => {
      const cx = x + (c.destra ? c.mm - 2 : 2)
      x += c.mm
      return { ...c, x: cx }
    })
    if (Math.abs(x - this.destra) > 0.01) throw Error('Larghezza della tabella PDF non valida.')
    const testa = () => {
      this.rett(14, this.y, this.larghezza, 8, inchiostro)
      for (const c of cols) this.testo(c.nome, c.x, this.y + 5.2, 8, true, '#ffffff', c.destra, c.mm - 4)
      this.y += 8
    }
    const passo = pt * 0.46
    const max = Math.floor((this.fine - this.inizio - 11.5) / passo)
    dati.forEach((r, i) => {
      const celle = cols.map((c, j) => {
        const val = r[j]
        const voci = Array.isArray(val) ? val : [val]
        return voci.flatMap((v, k) => {
          const forte = !!c.forte && !k
          const dim = k ? pt - 0.6 : pt
          this.stile(dim, forte)
          const larghezza = this.pdf.getTextWidth(pulisci(v))
          const linee = c.destra && larghezza < (c.mm - 4) * 1.3 ? [v] : this.righe(v, c.mm - 4, dim, forte)
          return linee.map(t => ({ t, forte, dim, colore: k ? secondario : inchiostro }))
        })
      })
      const n = Math.max(...celle.map(c => c.length), 1)
      const spazioFinale = i === dati.length - 1 ? riserva : 0
      const richiesta = Math.min(max, n) * passo + 3.5 + (i ? 0 : 8)
      const margine = richiesta + spazioFinale <= this.fine - this.inizio - 8 ? spazioFinale : 0
      const aCapo = this.y + richiesta + margine > this.fine
      if (aCapo) this.nuovaPagina()
      if (!i || aCapo) testa()
      for (let prima = 0; prima < n; prima += max) {
        if (prima) { this.nuovaPagina(); testa() }
        const h = Math.min(max, n - prima) * passo + 3.5
        if (i % 2 === 0) this.rett(14, this.y, this.larghezza, h, '#f7f6f8')
        celle.forEach((cella, j) => {
          const c = cols[j]
          cella.slice(prima, prima + max).forEach(({t, dim, forte, colore}, k) =>
            this.testo(t, c.x, this.y + 1 + (k + 1) * passo, dim, forte, colore, c.destra, c.mm - 4))
        })
        this.y += h
      }
    })
    this.rett(14, this.y, this.larghezza, 0.2, bordo)
    this.y += 5
  }

  fineDocumento() {
    const n = this.pdf.getNumberOfPages()
    for (let i = 1; i <= n; i++) {
      this.pdf.setPage(i)
      this.rett(14, this.fine + 4, this.larghezza, 0.25, bordo)
      this.testo(this.testata.piede, 14, this.fine + 10, 8, false, secondario, false, this.larghezza - 33)
      this.testo('Pagina ' + i + ' di ' + n, this.destra, this.fine + 10, 8, true, rubino, true)
    }
    return this.pdf
  }
}
