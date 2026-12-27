// Verifica automatica dei criteri di accettazione (KNOWLEDGE §8, §9, §4-§5)
import { generaSeed } from '@/lib/seed'
import { cercaRilasci, dataRilascio, rilasci } from '@/lib/rilasci'
import { applicaScontoManuale, calcolaRiga, ricalcolaOrdine, problemiInoltro, statoPromo } from '@/lib/pricing'
import { oggiISO } from '@/lib/format'
import type { Cliente, Ordine } from '@/types'
import { imponibileOrdiniAnnuale, stimaPremio, validaLivelliPremio } from '@/lib/premi'
import { haPrivilegio, privilegiDefault, risolviSessione } from '@/lib/privilegi'
import { CHIAVE_DB, CHIAVE_DB_PRECEDENTE, leggiArchivio, normalizzaDB } from '@/lib/persistenza'

let falliti = 0
function check(nome: string, cond: boolean, dettaglio = '') {
  if (cond) console.log(`  OK   ${nome}`)
  else { console.log(`  FAIL ${nome} ${dettaglio}`); falliti++ }
}

console.log('== Info versione ==')
check('registro in ordine e senza numeri mancanti', rilasci.every((r,i) =>
  r.numero === rilasci.length - i && (i === 0 || r.data <= rilasci[i-1].data)))
check('titoli, note e date validi', rilasci.every(r => r.titolo.trim() && r.note.length &&
  r.note.every(t => t.trim()) && new Date(r.data).toISOString().slice(0,10) === r.data))
check('solo il rilascio corrente attende il codice di compilazione', rilasci.every((r,i) =>
  i === 0 ? !r.codice : /^[0-9a-f]{7}$/.test(r.codice)))
check('data del rilascio indipendente dal fuso', dataRilascio('2026-12-27') === '27 dicembre 2026')
check('ricerca con più parole e per codice', cercaRilasci('Outlook TEMI').some(r => r.numero === 32) &&
  cercaRilasci('f456dcc')[0]?.numero === 32 && cercaRilasci('ace0001', 'ace0001')[0] === rilasci[0])
check('filtro per versione, data e accenti', cercaRilasci('v2').length === 1 && cercaRilasci('2')[0]?.numero === 2 &&
  cercaRilasci('quantita').length > 0 && cercaRilasci('16/12/2026').some(r => r.numero === 1))
check('ricerca vuota e senza risultati', !cercaRilasci('qzx998').length && cercaRilasci('   ').length === rilasci.length)

const db = generaSeed()
const oggi = oggiISO()

console.log('== §8 Copertura seed ==')
check('4 ditte mandanti', db.ditte.length === 4)
db.ditte.forEach((d) => {
  const nc = db.clienti.filter((c) => c.dittaId === d.id).length
  const na = db.articoli.filter((a) => a.dittaId === d.id).length
  const np = db.promo.filter((p) => p.dittaId === d.id).length
  check(`${d.ragioneSociale}: 150-300 clienti (${nc})`, nc >= 150 && nc <= 300)
  check(`${d.ragioneSociale}: 30-80 articoli (${na})`, na >= 30 && na <= 80)
  check(`${d.ragioneSociale}: 2-4 promo (${np})`, np >= 2 && np <= 4)
  const stati = new Set(db.promo.filter((p) => p.dittaId === d.id).map((p) => statoPromo(p, oggi)))
  check(`${d.ragioneSociale}: almeno una In corso`, stati.has('In corso'), `[${[...stati]}]`)
  check(`${d.ragioneSociale}: almeno una Programmata`, stati.has('Programmata'))
  check(`${d.ragioneSociale}: almeno una Scaduta`, stati.has('Scaduta'))
  check(`${d.ragioneSociale}: email ordini presente`, !!d.emailOrdini)
})
check('5-10 ordini seed', db.ordini.length >= 5 && db.ordini.length <= 10, `${db.ordini.length}`)
check('almeno 2 Da inoltrare', db.ordini.filter((o) => o.stato === 'Da inoltrare').length >= 2)
check('stati ordini misti', new Set(db.ordini.map((o) => o.stato)).size >= 2)
check('2-3 invii promo nello storico', db.inviiPromo.length >= 2 && db.inviiPromo.length <= 3)
check('utente demo mario.rossi/demo123 amministratore',
  db.utenti.some((u) => u.username === 'mario.rossi' && u.password === 'demo123' && u.ruolo === 'Amministratore'))
const conScontiSpeciali = db.clienti.filter((c) => c.scontiSpeciali.length > 0).length
const conPrezziNetti = db.clienti.filter((c) => c.prezziNetti.length > 0).length
const conMinime = db.clienti.filter((c) => c.quantitaMinime.length > 0).length
console.log(`  info: clienti con sconti speciali ${conScontiSpeciali}, prezzi netti ${conPrezziNetti}, minime ${conMinime}`)
check('molti clienti hanno sconti speciali', conScontiSpeciali > db.clienti.length * 0.3)
check('alcuni clienti hanno prezzi netti', conPrezziNetti > 20)
check('alcuni clienti hanno quantità minime', conMinime > 20)

console.log('== §4/§9 Calcoli riga ==')
// ordine seed: ricalcolo coerente
const ordineSeed = db.ordini[0]
const tot = ricalcolaOrdine({ ...ordineSeed }, ordineSeed.scontoTestataPct)
check('totali ordine seed coerenti (±0,02)',
  Math.abs(tot.totale - ordineSeed.totale) < 0.02 && Math.abs(tot.imponibile - ordineSeed.imponibile) < 0.02)

// §9.4: promo con soglia sopra/sotto
const ditta0 = db.ditte[0]
const promoSoglia = db.promo.find((p) => p.dittaId === ditta0.id && (p.modalita === 1 || p.modalita === 2) && p.soglia && statoPromo(p, oggi) === 'In corso' && p.target === 'articolo')
if (promoSoglia) {
  const art = db.articoli.find((a) => a.codice === promoSoglia.codiceArticolo)!
  const cliente = db.clienti.find((c) => c.dittaId === ditta0.id && c.prezziNetti.every((pn) => pn.codiceArticolo !== art.codice))!
  const sopra = calcolaRiga(art, cliente, db.promo, promoSoglia.soglia! + 5, oggi)
  const sotto = calcolaRiga(art, cliente, db.promo, Math.max(1, promoSoglia.soglia! - 1), oggi)
  check('§9.4 sopra soglia → promo applicata', sopra.fonte === 'promo', `${sopra.scontoEtichetta}`)
  check('§9.4 sotto soglia → condizioni standard', sotto.fonte === 'standard' || sotto.fonte === 'netto', `${sotto.scontoEtichetta}`)
  if (promoSoglia.modalita === 1) {
    const atteso = Math.round(art.prezzoListino * (1 - (cliente.scontoRiga + promoSoglia.valore) / 100) * 100) / 100
    check('§9.4 prezzo sopra soglia = listino − (sconto riga + extra)', Math.abs(sopra.prezzoNetto - atteso) < 0.02, `${sopra.prezzoNetto} vs ${atteso}`)
  } else {
    check('§9.4 prezzo sopra soglia = prezzo promo', Math.abs(sopra.prezzoNetto - promoSoglia.valore) < 0.001)
  }
} else {
  check('§9.4 esiste una promo in corso con soglia su articolo (Bianchi)', false)
}

// §9.5: fuori periodo → standard
const promoFutura = db.promo.find((p) => p.dittaId === ditta0.id && p.target === 'articolo' && statoPromo(p, oggi) === 'Programmata')
if (promoFutura) {
  const art = db.articoli.find((a) => a.codice === promoFutura.codiceArticolo)!
  const cliente = db.clienti.find((c) => c.dittaId === ditta0.id && c.prezziNetti.every((pn) => pn.codiceArticolo !== art.codice) && !c.scontiSpeciali.some((s) => s.codiceArticolo === art.codice))!
  const r = calcolaRiga(art, cliente, db.promo, 100, oggi)
  check('§9.5 promo programmata (futura) non applicata', r.fonte === 'standard', `${r.scontoEtichetta}`)
  const attesoStd = Math.round(art.prezzoListino * (1 - cliente.scontoRiga / 100) * 100) / 100
  check('§9.5 prezzo = listino − sconto riga', Math.abs(r.prezzoNetto - attesoStd) < 0.02, `${r.prezzoNetto} vs ${attesoStd}`)
} else check('§9.5 esiste una promo programmata su articolo (Bianchi)', false)

// §9.6: prezzo netto vince sulla promo
const clienteNetto = db.clienti.find((c) =>
  c.prezziNetti.some((pn) => {
    const art = db.articoli.find((a) => a.codice === pn.codiceArticolo)
    return art && db.promo.some((p) => p.target === 'articolo' && p.codiceArticolo === art.codice && statoPromo(p, oggi) === 'In corso')
  }))
if (clienteNetto) {
  const pn = clienteNetto.prezziNetti.find((x) => db.promo.some((p) => p.codiceArticolo === x.codiceArticolo && statoPromo(p, oggi) === 'In corso'))!
  const art = db.articoli.find((a) => a.codice === pn.codiceArticolo)!
  const r = calcolaRiga(art, clienteNetto, db.promo, 999, oggi)
  check('§9.6 prezzo netto vince su promo', r.fonte === 'netto' && Math.abs(r.prezzoNetto - pn.prezzo) < 0.001, `${r.scontoEtichetta} ${r.prezzoNetto}`)
} else console.log('  info: nessun cliente seed con netto su articolo in promo (casuale) — verifica manuale via UI')

// §9.7: quantità minima → avviso + blocco inoltro
const clienteMin = db.clienti.find((c) => c.quantitaMinime.length > 0)!
const min = clienteMin.quantitaMinime[0]
const artMin = db.articoli.find((a) => a.codice === min.codiceArticolo)!
const rigaSotto = calcolaRiga(artMin, clienteMin, db.promo, Math.max(1, min.minima - 1), oggi)
check('§9.7 riga sotto minima ha avviso evidente', !!rigaSotto.avvisoMinima)
const ordineFinto = { ...ricalcolaOrdine({ id: 't', numero: 't', data: oggi, clienteId: clienteMin.id, dittaId: artMin.dittaId, riferimento: '', righe: [rigaSotto], stato: 'Da inoltrare' as const }, clienteMin.scontoTestata) } as Ordine
const problemi = problemiInoltro(ordineFinto, clienteMin)
check('§9.7 inoltro bloccato finché non si corregge', problemi.some((p) => p.includes('minima')))
const rigaSopra = calcolaRiga(artMin, clienteMin, db.promo, min.minima, oggi)
check('§9.7 quantità = minima → nessun avviso', !rigaSopra.avvisoMinima)

// §4: cascata sconti standard 10% + 5%
const ditta1 = db.ditte[1]
const clienteManuale: Cliente = {
  id: 'test', dittaId: ditta1.id, ragioneSociale: 'Test', via: '', cap: '', citta: '', provincia: '',
  telefono: '', email: '', referente: '', scontoRiga: 10, scontoTestata: 5, pagamento: '', note: '',
  attivo: true,
  scontiSpeciali: [{ id: 's1', target: 'famiglia', famiglia: db.articoli.find((a) => a.dittaId === ditta1.id)!.famiglia, tipo: 'percentuale', valore: 5 }],
  prezziNetti: [], quantitaMinime: [], premiFineAnno: [],
}
const artTest = db.articoli.find((a) => a.dittaId === ditta1.id && a.famiglia === clienteManuale.scontiSpeciali[0].famiglia)!
const rTest = calcolaRiga(artTest, clienteManuale, [], 2, oggi)
const attesoTest = Math.round(Math.round(artTest.prezzoListino * 0.9 * 100) / 100 * 0.95 * 100) / 100
check('§4 cascata 10% + 5% su listino', Math.abs(rTest.prezzoNetto - attesoTest) < 0.02, `${rTest.prezzoNetto} vs ${attesoTest}`)
check('§4 etichetta "10% + 5%"', rTest.scontoEtichetta === '10% + 5%', rTest.scontoEtichetta)

console.log('== Premi annuali (stima demo) ==')
const ordinePremio: Ordine = { ...ordineSeed, clienteId: 'cliente-premio', dittaId: 'mandante-premio',
  data: '2026-01-01', stato: 'Inoltrato', imponibile: 1000, iva: 220, totale: 1220 }
const ordiniPremio: Ordine[] = [ordinePremio,
  { ...ordinePremio, data: '2026-12-31', imponibile: 500, totale: 610 },
  { ...ordinePremio, data: '2025-12-31', imponibile: 900 },
  { ...ordinePremio, data: '2027-01-01', imponibile: 999 },
  { ...ordinePremio, stato: 'Bozza', imponibile: 999 },
  { ...ordinePremio, stato: 'Da inoltrare', imponibile: 999 },
  { ...ordinePremio, clienteId: 'altro', imponibile: 999 },
  { ...ordinePremio, dittaId: 'altra', imponibile: 999 },
]
check('solo imponibile degli ordini Inoltrati nello stesso anno, cliente e ditta', imponibileOrdiniAnnuale('cliente-premio', 'mandante-premio', 2026, ordiniPremio) === 1500)
check('anno precedente distinto', imponibileOrdiniAnnuale('cliente-premio', 'mandante-premio', 2025, ordiniPremio) === 900)
check('anno senza ordini = zero', imponibileOrdiniAnnuale('cliente-premio', 'mandante-premio', 2024, ordiniPremio) === 0)
const livelli = [{ obiettivoFatturato: 1000, percentualePremio: 2 }, { obiettivoFatturato: 1500, percentualePremio: 3 }, { obiettivoFatturato: 2000, percentualePremio: 4 }]
check('sotto soglia nessun premio', stimaPremio(999.99, livelli).premioMaturato === 0)
check('soglia esatta inclusa', stimaPremio(1000, livelli).premioMaturato === 20)
check('seconda soglia applicata a intera base', stimaPremio(1500, livelli).premioMaturato === 45)
check('terza soglia applicata a intera base', stimaPremio(2500, livelli).premioMaturato === 100)
check('prossimo livello corretto', stimaPremio(1500, livelli).prossimoLivello?.obiettivoFatturato === 2000)
check('nessun prossimo livello oltre ultima soglia', stimaPremio(2500, livelli).prossimoLivello === undefined)
check('livelli non ordinati gestiti senza mutare input', stimaPremio(2500, [...livelli].reverse()).premioMaturato === 100)
check('arrotondamento del premio al centesimo', stimaPremio(1234.56, livelli).premioMaturato === 24.69)
const validi = [{ obiettivo: '2000', percentuale: '4' }, { obiettivo: '1000', percentuale: '2' }, { obiettivo: '1500', percentuale: '3' }]
check('valida e ordina tre livelli crescenti', validaLivelliPremio(validi).err.length === 0 && validaLivelliPremio(validi).livelli[0].obiettivoFatturato === 1000)
check('rifiuta obiettivi uguali', validaLivelliPremio([{ obiettivo: '1000', percentuale: '2' }, { obiettivo: '1000', percentuale: '3' }]).err.length > 0)
check('rifiuta premi uguali o decrescenti', [2, 1].every(p => validaLivelliPremio([{ obiettivo: '1000', percentuale: '2' }, { obiettivo: '1500', percentuale: String(p) }]).err.length > 0))
check('rifiuta quarto livello', validaLivelliPremio([...validi, { obiettivo: '3000', percentuale: '5' }]).err.length > 0)
check('rifiuta campi non finiti e percentuali non valide', ['Infinity', '0', '-1', '0.01', '51'].every(p => validaLivelliPremio([{ obiettivo: '1000', percentuale: p }]).err.length > 0))
check('rifiuta obiettivo infinito', validaLivelliPremio([{ obiettivo: 'Infinity', percentuale: '2' }]).err.length > 0)

console.log('== Sconto manuale ==')
const rigaManuale = applicaScontoManuale({ ...rTest, prezzoListino: 120, quantita: 10, avvisoMinima: 'test' }, 12.5)
check('sconto manuale ricalcola unitario e importo', rigaManuale.prezzoNetto === 105 && rigaManuale.importo === 1050 && rigaManuale.fonte === 'manuale')
check('sconto manuale non rimuove avviso minima', rigaManuale.avvisoMinima === 'test')
check('sconto non finito non altera riga', applicaScontoManuale(rigaManuale, NaN) === rigaManuale)
check('sconto limitato a 0 e 99,99%', applicaScontoManuale(rigaManuale, -2).scontoRiga === 0 && applicaScontoManuale(rigaManuale, 100).scontoRiga === 99.99)
check('sconto manuale conservabile alla nuova quantità', applicaScontoManuale({ ...rigaManuale, quantita: 20 }, rigaManuale.scontoRiga).importo === 2100)
console.log('== Privilegi demo ==')
const amministratore = db.utenti.find(u => u.ruolo === 'Amministratore')!
const lettore = db.utenti.find(u => u.ruolo === 'Sola lettura')!
check('nessun privilegio senza sessione', !haPrivilegio(null, 'ordini.crea'))
check('amministratore ha accesso anche con lista vuota', haPrivilegio(risolviSessione([{ ...amministratore, privilegi: [] }], amministratore.username), 'ordini.modifica'))
check('lettore senza modifica', !haPrivilegio(risolviSessione([{ ...lettore, privilegi: undefined }], lettore.username), 'ordini.modifica'))
check('privilegi personalizzati non sostituiti dai default', !haPrivilegio(risolviSessione([{ ...amministratore, ruolo: 'Ufficio ordini', privilegi: [] }], amministratore.username), 'ordini.crea'))
check('creazione e modifica sono distinti', !haPrivilegio(risolviSessione([{ ...lettore, privilegi: ['ordini.crea'] }], lettore.username), 'ordini.modifica'))
check('utente rimosso non mantiene sessione', risolviSessione([], amministratore.username) === null)
check('default ufficio ordini non amministra utenti', !privilegiDefault('Ufficio ordini').includes('utenti.gestisci'))

console.log('== Migrazione e persistenza demo ==')
const origine = JSON.stringify(db)
const normalizzato = normalizzaDB(origine, () => db.agenzia)
check('normalizzazione v2 conserva ordini e clienti', JSON.stringify(normalizzato.ordini) === JSON.stringify(db.ordini) && JSON.stringify(normalizzato.clienti) === JSON.stringify(db.clienti))
const v1 = JSON.parse(origine)
v1.version = 1
v1.clienti[0].premiFineAnno = [{ id: 'storico', dittaId: v1.clienti[0].dittaId, obiettivoFatturato: 1000, percentualePremio: 2 }]
delete v1.clienti[1].premiFineAnno
delete v1.ordini[0].righe[0].scontoRiga
delete v1.utenti[1].privilegi
delete v1.agenzia
const precedente = JSON.stringify(v1)
const archivi = new Map([[CHIAVE_DB_PRECEDENTE, precedente]])
const storage = { getItem: (chiave: string) => archivi.get(chiave) ?? null }
const migrato = leggiArchivio(storage, () => db)
check('recupera chiave v1 e conserva record e progressivo', migrato.version === 2 && migrato.ordini.length === db.ordini.length && migrato.clienti.length === db.clienti.length && migrato.prossimoNumeroOrdine === db.prossimoNumeroOrdine)
check('premio singolo storico migrato in livelli', migrato.clienti[0].premiFineAnno[0].livelli[0].percentualePremio === 2)
check('campi mancanti normalizzati', migrato.clienti[1].premiFineAnno.length === 0 && Number.isFinite(migrato.ordini[0].righe[0].scontoRiga) && !!migrato.agenzia && !!migrato.utenti[1].privilegi)
check('archivio originale lasciato intatto', archivi.get(CHIAVE_DB_PRECEDENTE) === precedente)
archivi.set(CHIAVE_DB, origine)
check('preferisce v2 quando entrambe le versioni esistono', leggiArchivio(storage, () => db).clienti[0].premiFineAnno[0]?.id !== 'storico')
archivi.set(CHIAVE_DB, '{corrotto')
let bloccato = false
try { leggiArchivio(storage, () => db) } catch { bloccato = true }
check('archivio corrotto non rimpiazzato silenziosamente', bloccato && archivi.get(CHIAVE_DB) === '{corrotto')

console.log(falliti === 0 ? '\nTUTTI I CONTROLLI SUPERATI' : `\n${falliti} CONTROLLI FALLITI`)
process.exit(falliti === 0 ? 0 : 1)
