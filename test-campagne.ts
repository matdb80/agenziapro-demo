import { PGlite } from '@electric-sql/pglite'
import { createApi, type WithIdentity } from './server/api'
import { nuovaBozza, type CalcoloBozza, type DatiBozza } from './src/lib/bozze'
import type { Verifica, Report } from './src/lib/campagne'
import { creaExcel } from './src/lib/promo-excel'
import { condizioni, riconosci } from './src/lib/promo-import'
import { strFromU8, unzipSync } from 'fflate'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const db = new PGlite()
const id = (n: number) => '22222222-2222-4222-8222-' + String(n).padStart(12, '0')
const a = id(1),
  b = id(2),
  ma = id(11),
  mb = id(12),
  u = id(71),
  reader = id(72),
  other = id(73),
  limited = id(74)
let checks = 0
const ok = (s: string) => {
  checks++
  console.log('  OK ' + s)
}
try {
  for (const name of [
    'db/migrations/001_core.sql',
    'db/migrations/002_neon_identity.sql',
    'db/seed-collaudo.sql',
    'db/migrations/003_anagrafiche.sql',
    'db/seed-anagrafiche.sql',
    'db/migrations/004_bozze_ordini.sql',
    'db/seed-bozze.sql',
    'db/migrations/005_consultazioni.sql',
    'db/migrations/006_scaglioni.sql',
    'db/migrations/007_registro_email.sql',
    'db/migrations/008_email_referenti.sql',
    'db/migrations/009_repository_archivio.sql',
    'db/migrations/010_codici_cliente.sql',
    'db/migrations/011_anagrafica_mandanti.sql',
    'db/migrations/012_condizioni_clienti.sql',
    'db/migrations/013_bozze_estese.sql',
    'db/migrations/015_famiglie.sql',
    'db/migrations/017_campagne.sql',
    'db/migrations/018_catalogo_promo.sql',
    'db/migrations/023_fasce_migliorative.sql','db/migrations/024_protezione_prezzi.sql','db/migrations/025_identita_clienti.sql','db/migrations/026_reinvii.sql',
    'db/migrations/031_originali_ordine.sql',
  ])
    await db.exec(await readFile(new URL('./' + name, import.meta.url), 'utf8'))
  await db.query(
    "INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome) VALUES ($1,$2,'test','editor','Editor'),($3,$2,'test','reader','Reader'),($4,$5,'test','other','Other'),($6,$2,'test','limited','Limited')",
    [u, a, reader, other, b, limited],
  )
  for (const [ag, us, m, permissions] of [
    [
      a,
      u,
      ma,
      ['clienti.scrivi', 'ordini.leggi', 'ordini.bozze', 'ordini.sconto_manuale', 'clienti.leggi', 'articoli.leggi'],
    ],
    [a, reader, ma, ['ordini.leggi']],
    [b, other, mb, ['ordini.leggi', 'ordini.bozze', 'clienti.leggi', 'articoli.leggi']],
    [a, limited, ma, ['ordini.leggi', 'ordini.bozze', 'clienti.leggi', 'articoli.leggi']],
  ] as const)
    for (const p of permissions) await db.query('INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,$4)', [ag, us, m, p])
  const withIdentity: WithIdentity<string> = (subject, fn, write = false) =>
    db.transaction(async (tx) => {
      if (!write) await tx.exec('SET TRANSACTION READ ONLY')
      await tx.exec('SET LOCAL ROLE agenziapro_runtime')
      await tx.query("SELECT set_config('agenziapro.issuer','test',true),set_config('agenziapro.subject',$1,true)", [
        subject,
      ])
      return fn(tx)
    })
  const api = createApi(withIdentity, async (h) => (h.startsWith('Bearer ') ? h.slice(7) : null))
  const call = (path: string, method = 'GET', user = 'editor', body?: unknown) =>
    api(
      new Request('https://test.invalid' + path, {
        method,
        headers: { authorization: user ? 'Bearer ' + user : '', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    )
  const url = (suffix = '', m = ma) => '/api/bozze' + suffix + '?mandante=' + m
  async function check<T = unknown>(label: string, res: Promise<Response>, status: number): Promise<T> {
    const r = await res
    const j = await r.json()
    assert.equal(r.status, status, label + ': ' + JSON.stringify(j))
    ok(label)
    return j as T
  }
  const data = (qty = '20', art = id(81)): DatiBozza => ({
    ...nuovaBozza(),
    data_ordine: '2026-12-17',
    anno_listino: 2026,
    cliente_id: id(41),
    righe: [{ articolo_id: art, quantita: qty, sconto_manuale: null }],
  })
  const calc = (d: unknown, user = 'editor', m = ma) => call(url('/calcola', m), 'POST', user, d)
  const path = '/api/campagne?mandante=' + ma
  const r = { codice: '0001-A', valore: 7.3, soglia: 20, tipo: 'netto', listino: 15.66 }
  const c = {
    id: id(701),
    revisione: 0,
    nome: 'Primavera',
    anno: 2026,
    dal: '2026-01-03',
    al: '2026-12-17',
    provvigione: 5,
    stato: 'attiva',
    documento: null,
    righe: [r, { ...r, soglia: 50, valore: 7 }],
  }
  const post = (dati: unknown, azione = 'salva', who = 'editor') => call(path, 'POST', who, { dati, azione })
  const save = (label: string, dati: unknown, azione = 'salva') => check<Verifica>(label, post(dati, azione), 200)
  await check('anonimo', call(path, 'GET', ''), 401)
  await check('nessun diritto catalogo', call(path, 'GET', 'reader'), 403)
  const catalogo = path + '&catalogo=1&anno=2026'
  await check('modello riservato', call(catalogo, 'GET', 'reader'), 403)
  await check('modello di un’altra agenzia', call(catalogo, 'GET', 'other'), 403)
  await check('anno listino non valido', call(catalogo.replace('2026', '2101')), 400)
  for (const who of ['other', 'reader']) {
    const negato = await withIdentity(who, (tx) => tx.query('SELECT * FROM agenzia.catalogo_promo($1, 2026)', [ma]))
    assert.equal(negato.rows.length, 0)
  }
  ok('la funzione rispetta agenzia, mandante e permessi')
  const modello = await check<{
    anno: number
    dati: { codice: string; descrizione: string; listino: number | null }[]
  }>('catalogo ordinato della sola mandante selezionata', call(catalogo), 200)
  assert.deepEqual(
    modello.dati.map((x) => x.codice),
    ['0001-A', '0002-A', '0003-A'],
  )
  assert.equal(modello.anno, 2026)
  assert.deepEqual(modello.dati[0], { codice: '0001-A', descrizione: 'Articolo sintetico A1', listino: 100 })
  const precedente = await check<typeof modello>(
    'listino dell’anno scelto',
    call(catalogo.replace('2026', '2025')),
    200,
  )
  assert.equal(precedente.anno, 2025)
  assert.equal(precedente.dati[0].listino, 90)
  assert.equal(precedente.dati[1].listino, 6.003)
  const assente = await check<typeof modello>(
    'anno senza listino, nessun prezzo sostitutivo',
    call(catalogo.replace('2026', '2024')),
    200,
  )
  assert.equal(assente.dati.length, 3)
  assert.ok(assente.dati.every((r) => r.listino === null))
  await db.query(
    `INSERT INTO agenzia.articoli(agenzia_id,mandante_id,codice,descrizione)
    SELECT $1,$2,'SENZA-' || i,'Prova' FROM generate_series(1,501) i`,
    [a, ma],
  )
  const completo = await check<typeof modello>('catalogo oltre 500, anche senza listino', call(catalogo), 200)
  assert.equal(completo.dati.length, 504)
  assert.equal(completo.dati[3].listino, null)
  const articoli = Array.from({ length: 9993 }, (_, i) => ({
    codice: String(i + 1).padStart(6, '0'),
    descrizione: 'Prova <A> & B',
    listino: i === 1 ? null : 15.665,
  }))
  const file = unzipSync(creaExcel(ma, articoli, 2026))
  const xml = strFromU8(file['xl/worksheets/sheet1.xml'])
  assert.match(xml, /r="A2" s="1" t="inlineStr".*?>000001</)
  assert.ok(xml.includes('Prova &lt;A&gt; &amp; B'))
  assert.ok(xml.includes('ref="A1:G9994"') && xml.includes('>009993<'))
  assert.ok(xml.includes('Listino 2026 €') && xml.includes('<c r="C2" s="7"><v>15.665</v></c>'))
  assert.ok(xml.includes('<c r="C3" s="7"/>') && xml.includes('sqref="D2:D10494"'))
  assert.ok(strFromU8(file['xl/workbook.xml']).includes(ma))
  ok('modello filtrabile con codici come testo, descrizioni e mandante')
  const vecchieColonne = riconosci({
    A: 'Codice',
    B: 'Descrizione',
    C: 'Tipo promo',
    D: 'Da quantità',
    E: 'Netto unitario €',
    F: 'Extra (punti %)',
  })
  const colonne = riconosci({
    A: 'Codice',
    B: 'Descrizione',
    C: 'Listino 2026 €',
    D: 'Tipo promo',
    E: 'Da quantità',
    F: 'Netto unitario €',
    G: 'Extra (punti %)',
  })
  assert.equal(colonne.listino, 'C')
  const righeExcel = articoli.map((art, i) => ({
    n: i + 2,
    celle: { A: art.codice, B: art.descrizione, C: String(art.listino ?? ''), D: '', E: '', F: '', G: '' },
  }))
  assert.throws(() => condizioni(righeExcel, colonne), /Nessuna promo/)
  for (let j = 0; j < 20; j++) {
    const riga = righeExcel[Math.floor((j * 9992) / 19)]
    if (j % 2) riga.celle.G = '5'
    else Object.assign(riga.celle, { D: 'netto', E: '20', F: '7,30' })
  }
  const venti = condizioni(righeExcel, colonne)
  assert.equal(venti.length, 20)
  assert.deepEqual(venti[0], { codice: '000001', tipo: 'netto', soglia: 20, valore: 7.3, listino: 15.665 })
  assert.deepEqual(venti.at(-1), { codice: '009993', tipo: 'extra', soglia: null, valore: 5, listino: 15.665 })
  ok('solo 20 righe compilate su 9.993, soglia inclusa e tipo facoltativo')
  const prova = (celle: Record<string, string>) =>
    condizioni([{ n: 912, celle: { A: '0001-A', ...celle } }], vecchieColonne)
  for (const celle of [
    { D: '20' },
    { C: 'netto' },
    { E: '7', F: '5' },
    { C: 'extra', E: '7' },
    { F: '100' },
    { E: '7', D: '0' },
  ])
    assert.throws(() => prova(celle), /Riga Excel 912/)
  assert.throws(() => condizioni(Array(501).fill(righeExcel[0]), colonne), /500/)
  ok('righe parziali, incoerenti e oltre il limite')
  const originale = riconosci({ A: 'Codice', B: 'Listino', C: 'Tipo promo', D: 'Soglia', E: 'Valore' })
  assert.deepEqual(
    condizioni([{ n: 2, celle: { A: r.codice, B: '15,66', C: 'netto', D: '20', E: '7,30' } }], originale),
    [r],
  )
  const esterno = riconosci({ A: 'Sconto extra %', B: 'Cod. articolo', C: 'Q.tà minima', D: 'Note' })
  assert.deepEqual(condizioni([{ n: 3, celle: { A: '5%', B: '001', C: '12' } }], esterno), [
    { codice: '001', tipo: 'extra', soglia: 12, valore: 5, listino: null },
  ])
  assert.throws(() => condizioni([], { ...esterno, netto: 'A' }), /un solo significato/)
  assert.equal(riconosci({ A: 'Prezzo netto', B: 'Netto promo' }).netto, '')
  ok('vecchio modello, intestazioni riordinate e abbinamenti ambigui')
  await check('permesso prezzo mancante', post(c, 'salva', 'limited'), 403)
  await check('mandante estranea', call(path.replace(ma, mb)), 403)
  await check('date invertite', post({ ...c, al: '2025-12-01' }), 400)
  await check('documento non in cartella', post({ ...c, documento: id(701) }), 400)
  await db.exec(
    "UPDATE agenzia.listini_annuali SET prezzo=15.66 WHERE articolo_id='" +
      id(81) +
      "' AND anno=2026; UPDATE agenzia.condizioni_generali SET sconto_riga=50 WHERE cliente_id='" +
      id(41) +
      "'",
  )
  assert.match((await save('sovrapposizione con promo storica', c)).controlli[0].errore!, /già attiva/)
  await db.exec("DELETE FROM agenzia.condizioni_riga WHERE id='" + id(91) + "'")
  const controllaListino = (prezzo: string) =>
    condizioni([{ n: 2, celle: { A: r.codice, C: prezzo, F: '7,30' } }], colonne)
  const cambiato = await save(
    'listino modificato dopo il download',
    { ...c, righe: controllaListino('100') },
    'verifica',
  )
  assert.equal(cambiato.controlli[0].errore, 'Listino diverso dal catalogo')
  assert.ok((await save('listino del modello aggiornato', { ...c, righe: controllaListino('15,66') }, 'verifica')).ok)
  for (const [msg, righe] of Object.entries({
    duplicato: [r, r],
    peggiorativo: [r, { ...r, soglia: 30, valore: 8 }],
    inesistente: [r, { ...r, codice: 'Z' }],
    prezzo: [{ ...r, valore: 17 }],
    listino: [{ ...r, listino: 10 }],
  }))
    assert.equal((await save(msg, { ...c, righe })).salvata, false)
  assert.equal((await save('anteprima', c, 'verifica')).ok, true)
  const daModello = await save(
    'modello senza listino manuale',
    { ...c, righe: prova({ D: '20', E: '7,30' }) },
    'verifica',
  )
  assert.equal(daModello.ok, true)
  assert.equal(daModello.controlli[0].prezzo, 15.66)
  assert.equal((await check<{ dati: unknown[] }>('nessuna scrittura parziale', call(path), 200)).dati.length, 0)
  assert.equal((await save('bozza', { ...c, stato: 'bozza' })).salvata, true)
  const prezzo = (label: string, d: DatiBozza) => check<CalcoloBozza>(label, calc(d), 200)
  assert.equal((await prezzo('bozza senza effetto', data())).righe[0].netto, 7.83)
  assert.equal((await save('attivazione', { ...c, revisione: 1 })).salvata, true)
  await check('revisione scaduta', post({ ...c, revisione: 1 }), 409)
  assert.equal((await save('sovrapposizione campagne', { ...c, id: id(702) })).ok, false)
  const p = (await prezzo('19 pezzi', data('19'))).righe[0]
  assert.equal(p.importo, 148.77)
  assert.equal(p.promo?.prossima?.delta, -2.77)
  assert.equal(p.promo?.prossima?.importo, 146)
  const q = await prezzo('20 pezzi, fine inclusa', data())
  assert.equal(q.righe[0].netto, 7.3)
  assert.equal(q.righe[0].promo?.prossima?.quantita, 50)
  assert.equal((await prezzo('50 pezzi, inizio incluso', { ...data('50'), data_ordine: c.dal })).righe[0].netto, 7)
  assert.equal((await prezzo('scaduta', { ...data(), data_ordine: '2026-12-18' })).righe[0].promo, undefined)
  assert.equal(
    (await prezzo('priorità manuale', { ...data(), righe: [{ ...data().righe[0], sconto_manuale: '10' }] })).righe[0]
      .fonte,
    'manuale',
  )
  const bozza = { id: id(780), revisione: 0, dati: data(), versione_calcolo: q.versione_calcolo }
  await check('salvataggio con promo', call(url(), 'POST', 'editor', bozza), 201)
  await check(
    'contatto altra agenzia',
    call(path, 'POST', 'editor', { azione: 'contatto', id: c.id, cliente: id(42), esito: 'Visitato' }),
    404,
  )
  await check(
    'contatto',
    call(path, 'POST', 'editor', { azione: 'contatto', id: c.id, cliente: id(41), esito: 'Interessato' }),
    201,
  )
  const mail = {
    id: id(799),
    campagna: c.id,
    revisionePromo: 2,
    cliente: id(41),
    ordine: null,
    destinatario: 'demo@example.org',
    oggetto: 'Promo',
    testo: 'Esempio',
    allegati: [{ filename: 'promo.pdf', content: Buffer.from('%PDF-1.4\n%%EOF').toString('base64') }],
    confermato: true,
    modalita: 'simulata',
  }
  await check('simulazione collegata', call('/api/email?mandante=' + ma, 'POST', 'editor', mail), 201)
  const rep = await check<Report>('risultati per campagne', call(path + '&id=' + c.id + '&report=1'), 200)
  assert.equal(rep.risultati.importo, 120)
  assert.equal(rep.risultati.stima, 6)
  assert.equal(rep.risultati.valore_bozze, 146)
  assert.equal(rep.registro.length, 2)
  assert.equal(rep.risultati.simulate, 1)
  assert.equal(rep.risultati.inviate, 0)
  const peggio = await save('promo meno conveniente', { ...c, revisione: 2, righe: [{ ...r, valore: 9 }] })
  assert.equal(peggio.ok, true)
  assert.ok(peggio.controlli[0].esclusi >= 1)
  await check(
    'blocco email su revisione superata',
    call('/api/email?mandante=' + ma, 'POST', 'editor', { ...mail, id: id(800) }),
    409,
  )
  assert.equal((await prezzo('mantiene prezzo più basso', data())).righe[0].netto, 7.83)
  await check('ricalcolo obbligatorio', call(url(), 'POST', 'editor', { ...bozza, id: id(781) }), 409)
  assert.equal(
    (await save('extra percentuale', { ...c, revisione: 3, righe: [{ ...r, tipo: 'extra', valore: 10 }] })).ok,
    true,
  )
  assert.equal((await prezzo('extra additivo', data())).righe[0].netto, 6.264)
  assert.equal((await save('sospensione', { ...c, revisione: 4, stato: 'sospesa' })).ok, true)
  assert.equal((await prezzo('ritorno al prezzo standard', data())).righe[0].netto, 7.83)
  console.log('CAMPAGNE: ' + checks + ' controlli superati')
} finally {
  await db.close()
}
