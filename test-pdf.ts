import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { creaPdfOrdine } from '@/lib/pdf'
import { generaSeed } from '@/lib/seed'
import { ricalcolaOrdine } from '@/lib/pricing'

const db = generaSeed()
const ordine = db.ordini[0]
const ditta = db.ditte.find(d => d.id === ordine.dittaId)!
const cliente = db.clienti.find(c => c.id === ordine.clienteId)!
// PNG di prova 3x1, visibile e non quadrato: verifica anche la proporzione del logo.
const agenzia = { ...db.agenzia, logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAMAAAABCAIAAACUgoPjAAAAEklEQVR4nGP8Oo/b4OgDBgYGABZnA3Wf5JMFAAAAAElFTkSuQmCC' }
const singolo = creaPdfOrdine(ordine, ditta, cliente, db.agenzia)
assert.equal(singolo.getNumberOfPages(), 1)
const righe = Array.from({ length: 34 }, (_, i) => ({
  ...ordine.righe[0], codiceArticolo: `TEST-${String(i + 1).padStart(3, '0')}`,
  descrizione: `Descrizione estesa della riga ${i + 1} con caratteristiche aggiuntive e riferimento finale FINE-${i + 1}.`,
  scontoEtichetta: '12,5% (manuale)', fonte: 'manuale' as const,
  scontoRiga: 12.5, prezzoListino: 120, prezzoNetto: 105, quantita: 10, importo: 1050,
}))
const complesso = ricalcolaOrdine({ ...ordine, righe, riferimento: 'Riferimento commerciale con testo lungo che deve andare a capo senza sovrapporsi ai dati del pagamento.' }, 5)
const multiplo = creaPdfOrdine(complesso, ditta, cliente, agenzia)
assert.ok(multiplo.getNumberOfPages() > 1, 'ordine multipagina')
assert.ok(multiplo.output().includes('/Subtype /Image'), 'logo incorporato')
const output = process.argv[2]
if (output) {
  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'ordine-singolo.pdf'), Buffer.from(singolo.output('arraybuffer')))
  writeFileSync(join(output, 'ordine-multipagina.pdf'), Buffer.from(multiplo.output('arraybuffer')))
}
console.log(`PDF: ordine singolo 1 pagina; ordine complesso ${multiplo.getNumberOfPages()} pagine; logo incorporato.`)
