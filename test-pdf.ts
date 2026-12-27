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

// Moduli del collaudo connesso. Solo dati sintetici per i facsimili.
import { pdfBozza, pdfStorico } from './src/lib/pdf-bozza'
import { pdfCliente, pdfElenco } from './src/lib/pdf-statistiche'
import { elencoCompleto, type SchedaStatistica, type Cliente, type Report } from './src/lib/statistiche'
import { nuovaBozza, type BozzaSalvata } from './src/lib/bozze'
import { marchioAgenda } from './src/lib/marchio-agenda'
import { readFileSync } from 'node:fs'

assert.equal(marchioAgenda.split(',')[1], readFileSync('src/assets/agenda-originale.webp').toString('base64'))
const nome = 'Linea Sicurezza  ·  Facsimile'
const cl = { codice: '004128', nome: 'Serramenti Aurora S.r.l.', indirizzo: 'Via delle Officine 12', cap: '32100',
  citta: 'Belluno', provincia: 'BL', pagamento: 'Bonifico a 60 giorni fine mese' }
const prodotti: [string, string, number, number][] = [
  ['SR-4012-DX', 'Serratura da infilare per montante stretto, entrata 35 mm', 24, 48.50],
  ['CL-3035-NI', 'Cilindro europeo 30 + 35 mm, finitura nichelata', 30, 26.75],
  ['IN-9220', 'Incontro regolabile in acciaio zincato, destro', 24, 8.25],
  ['MA-4410-NS', 'Coppia di maniglie con rosetta, nero satinato', 12, 41.00],
  ['VT-0540', 'Kit di fissaggio con viti per profili in alluminio', 40, 4.50],
]
const articoli = prodotti.map(([codice, descrizione, quantita, listino], i) => ({
  articolo_id: 'a' + i, codice, descrizione, um: 'pz', quantita, listino, netto: +(listino * 0.6).toFixed(3),
  importo: +(listino * 0.6 * quantita).toFixed(2), fonte: 'standard', sconto: '40%', minima: null, sotto_minima: false,
}))
const lordo = articoli.reduce((s, r) => s + r.importo, 0)
const bozza: BozzaSalvata = {
  id: 'b1', numero: 128, revisione: 2,
  dati: { ...nuovaBozza(), cliente_id: 'c1', anno_listino: 2026, data_ordine: '2026-12-22', tipo_ordine: 'Riassortimento',
    riferimento: 'Acquisto 482 del 21/12/2026', consegna: 'Entro il 18 gennaio 2027', destinatario: 'Magazzino centrale',
    indirizzo_destinazione: 'Via del Lavoro 8, 32032 Feltre (BL)', note: 'Verificare con il magazzino la disponibilità per una consegna unica.',
    righe: articoli.map(r => ({ articolo_id: r.articolo_id, quantita: String(r.quantita), sconto_manuale: null })) },
  calcolo: { cliente: cl, righe: articoli, lordo, sconto_testata: 3, imponibile: +(lordo * 0.97).toFixed(2),
    minime_rispettate: true, versione_calcolo: 'esempio' },
}
const interna = pdfBozza(bozza, nome)
const esterna = pdfBozza(bozza, nome, true)
assert.ok(interna.output().includes('Verificare con il magazzino'))
assert.ok(!esterna.output().includes('Verificare con il magazzino'))
const indicativa = { ...bozza, dati: { ...bozza.dati, data_consegna:'2027-01-15', consegna:'Concordare lo scarico' } }
assert.ok(pdfBozza(indicativa, nome).output().includes('15/01/2027'))
assert.ok(!pdfBozza(indicativa, nome, true).output().includes('15/01/2027'))
assert.ok(pdfBozza(indicativa, nome, true).output().includes('Concordare lo scarico'))
assert.ok(pdfBozza({...indicativa, dati:{...indicativa.dati, data_consegna_cliente:true}}, nome, true).output().includes('15/01/2027'))
const lunga = pdfBozza({ ...bozza, calcolo: { ...bozza.calcolo, righe: Array.from({length: 50}, (_, i) =>
  ({...articoli[0], codice: 'COD-' + (i + 1), descrizione: 'Finitura di prova '.repeat(5) + 'FINE-' + (i + 1) })) } }, nome)
assert.ok(lunga.getNumberOfPages() > 2)
assert.ok(lunga.output().includes('FINE-50'))
assert.equal(lunga.output().split('Articolo e descrizione').length - 1, lunga.getNumberOfPages())
assert.equal(lunga.output().split('Imponibile').length - 1, 1)

assert.throws(() => pdfBozza({ ...bozza, calcolo: { ...bozza.calcolo, minime_rispettate: false } }, nome, true))
const storico = pdfStorico({
  numero: '2025/0182', codice_cliente: cl.codice, ragione_sociale: cl.nome, valuta: 'EUR', imponibile: String(lordo),
  stato: 'inoltrato', data_ordine: '2025-11-18',
}, nome, articoli.map((r, i) => ({
  id: String(i), articolo_id: null, codice_snapshot: r.codice, descrizione_snapshot: r.descrizione, um: r.um,
  quantita: String(r.quantita), listino_unitario: String(r.listino), sconti_sequenza: [40],
  netto_unitario: String(r.netto), importo: String(r.importo),
})))
const mesi = [3100,2650,3860,2340,4120,2560,3750,880,4170,3420,4610,3200].map((ordinato, i) => ({
  mese: i + 1, ordinato, precedente: [2380,2430,3610,2380,3100,3150,2540,480,3990,2950,3820,2170][i], numero: 2, numero_prec: 1,
}))
const ora = mesi.reduce((s, r) => s + r.ordinato, 0)
const prima = mesi.reduce((s, r) => s + r.precedente, 0)
const persona: Cliente = { id: 'c1', codice_cliente: cl.codice, ragione_sociale: cl.nome, provincia: cl.provincia,
  numero: 24, ordinato: ora, precedente: prima, ultimo: '2026-12-22', medio: +(ora/24).toFixed(2),
  incomplete: false, prezzi: [{um:'pz', prezzo: ora/2000}] }
const scheda: SchedaStatistica = {
  oggi:'2026-12-27',dal:'2026-01-01',al:'2026-12-27',prima_dal:'2025-01-01',prima_al:'2025-12-27',valuta:'EUR',valute:['EUR'],
  ordini:true,ordinato:String(ora),precedente:String(prima),numero:24,numero_prec:12,attesa:0,valore_attesa:null,archivio:0,
  attivi:1,ultimo:persona.ultimo,totale:1,dati:[persona],mesi,
  anni:[ora,prima,30200,25500,21800].flatMap((tot,i) => (i ? [false,true] : [false]).map(intero => {
    const anno = 2026-i, ordinato=tot+(intero?350:0), numero=[24,12,16,14,12][i]+Number(intero), pezzi=2000-100*i+(intero?14:0)
    return {anno,al:anno+'-12-27',intero,numero,ordinato,medio:ordinato/numero,pezzi,unitario:ordinato/pezzi,altre_um:false,incomplete:false}
  })),
}
const schedaPdf = pdfCliente(scheda,nome,persona.id)
assert.throws(()=>pdfCliente(scheda,nome,'altra'))
assert.throws(()=>pdfCliente({...scheda,mesi:[]},nome,persona.id))
// Importi NUMERIC(20,4). I mesi arrotondati separatamente darebbero
// 30,00 e 40,02 al posto di 30,01 e 40,01.
const frazioni: SchedaStatistica = {
  ...scheda, numero: 2, numero_prec: 2, ordinato: '30.0098', precedente: '40.0102',
  dati: [{...persona, numero: 2, ordinato: '30.0098', precedente: 40.0102}],
  mesi: [
    {mese: 1, numero: 1, numero_prec: 1, ordinato: '10.0049', precedente: '15.0051'},
    {mese: 3, numero: 1, numero_prec: 1, ordinato: '20.0049', precedente: '25.0051'},
  ],
  anni: [],
}
const decimali = pdfCliente(frazioni, nome, persona.id).output()
assert.ok(decimali.includes('30,01') && decimali.includes('40,01'))
for (const k of ['ordinato', 'precedente'] as const) {
  const errato = k === 'ordinato' ? '10.0048' : '15.0050'
  assert.throws(() => pdfCliente({...frazioni, mesi: [{...frazioni.mesi[0], [k]: errato}, frazioni.mesi[1]]},
    nome, persona.id), /non coincidono/)
  assert.throws(() => pdfCliente({...frazioni, dati: [{...frazioni.dati[0], [k]: k === 'ordinato' ? '30.0099' : '40.0103'}]},
    nome, persona.id), /non coincidono/)
}
for (const errato of ['10.00491', '', 'NaN', 'Infinity', '10,0049']) {
  assert.throws(() => pdfCliente({...frazioni, mesi: [{...frazioni.mesi[0], ordinato: errato}, frazioni.mesi[1]]},
    nome, persona.id), /non valido/)
}
const senzaOrdini: SchedaStatistica = {...frazioni, numero: 0, numero_prec: 0, ordinato: null, precedente: null,
  dati: [{...persona, numero: null, ordinato: null, precedente: null, medio: null, ultimo: null, prezzi: []}], mesi: []}
assert.ok(pdfCliente(senzaOrdini, nome, persona.id).output().includes('0 ordini'))
const soloPrima = {...frazioni, numero: 0, ordinato: null, dati: [{...frazioni.dati[0], numero: 0, ordinato: null}],
  mesi: frazioni.mesi.map(m => ({...m, numero: 0, ordinato: null}))}
assert.ok(pdfCliente(soloPrima, nome, persona.id).output().includes('Fermo'))
assert.throws(() => pdfCliente({...soloPrima, ordinato: '0.0000'}, nome, persona.id), /non coincidono/)
const voci: [string,string,number,number,number][] = [
  ['Falegnameria del Borgo','TV',32160,33820,19],['Metalprofilo Est','VI',28540,26330,17],
  ['Finestre delle Alpi','TN',18950,12350,14],['Infissi di Collina','PD',14190,15480,10],
  ['Laboratorio del Vetro','BL',13580,0,9],['Portoni Valbruna','UD',11640,10050,8],
  ['Centro Serramenti Nord','VE',0,8340,0],
]
const elenco = [persona,...voci.map(([ragione_sociale,provincia,ordinato,precedente,numero],i) => ({
  id:'cliente-'+i, codice_cliente:String(5230+i).padStart(6,'0'), ragione_sociale,provincia,numero,ordinato:ordinato||null,
  precedente:precedente||null,ultimo:numero?'2026-11-'+(25-i):'2025-08-03',medio:numero?+(ordinato/numero).toFixed(2):null,
  incomplete:i===2,prezzi:numero&&i!==2?[{um:'pz',prezzo:ordinato/(1200-i*130)}]:[],
}))]
const filtri={gruppo:'tutti',ordine:'ordinato',termine:''}
const listaFrazioni = {...frazioni, totale: 3, dati: [
  {...persona, id: 'a', ordinato: '10.0049', precedente: 15.0051},
  {...persona, id: 'b', ordinato: '20.0049', precedente: '25.0051'},
  {...senzaOrdini.dati[0], id: 'c'},
]}
const sommaElenco = pdfElenco(listaFrazioni, nome, filtri).output()
assert.ok(sommaElenco.includes('30,01') && sommaElenco.includes('40,01'))
assert.ok(!sommaElenco.includes('30,00') && !sommaElenco.includes('40,02'))
console.log('PDF statistiche: quattro decimali, confronto dei periodi, somme filtrate e anomalie verificati')
const rapporto={...scheda,totale:elenco.length,dati:elenco}
const elencoPdf=pdfElenco(rapporto,nome,filtri)
assert.throws(()=>pdfElenco({...rapporto,totale:12},nome,filtri))
const tanti=Array.from({length:217},(_,i)=>({...persona,id:'r'+i,ragione_sociale:'Ragione sociale estesa del cliente di prova '+i}))
const vista:Report={...rapporto,totale:tanti.length,dati:tanti.slice(30,60)}
const percorso='/api/statistiche-clienti?mandante=test&offset=30&limit=30&gruppo=attivi&q=prova&ordine=calo&valuta=EUR'
const tutte=await elencoCompleto(async <T>(path:string)=>{
  const p=new URL(path,'https://test.invalid').searchParams
  assert.equal(p.get('al'),scheda.al);assert.equal(p.get('q'),'prova');assert.equal(p.get('gruppo'),'attivi')
  assert.equal(p.get('ordine'),'calo');assert.equal(p.get('limit'),'100')
  const off=Number(p.get('offset'))
  return {...vista,dati:tanti.slice(off,off+100)} as T
},percorso,vista)
assert.equal(tutte.dati.length,217)
const paginato=pdfElenco(tutte,nome,filtri)
assert.ok(paginato.getNumberOfPages()>5 && paginato.output().includes('prova 216'))
await assert.rejects(elencoCompleto(async <T>()=>({...vista,dati:tanti.slice(0,100)}) as T,percorso,vista))
for(const [file,doc] of Object.entries({bozza:interna,cliente:esterna,storico,scheda:schedaPdf,elenco:elencoPdf})){
  assert.ok(doc.output().includes('/Subtype /Image'),file)
  if(output)writeFileSync(join(output,'agenda-'+file+'.pdf'),Buffer.from(doc.output('arraybuffer')))
  console.log('Agenda',file,doc.getNumberOfPages())
}
console.log('PDF Agenda, archivio, statistiche e filtri su 217 clienti verificati')
