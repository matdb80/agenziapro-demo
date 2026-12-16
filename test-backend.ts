import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { createApi, hashToken, type WithSession } from './server/api'

const db = new PGlite()
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const a = id(1), b = id(2), m1 = id(11), m2 = id(12), m3 = id(13)
const u1 = id(21), u2 = id(22), u3 = id(23)
const c1 = id(31), c2 = id(32), c3 = id(33), cm1 = id(41), cm2 = id(42), cm3 = id(43)
const o1 = id(51), o2 = id(52), o3 = id(53)
const t1 = randomBytes(32).toString('hex'), t2 = randomBytes(32).toString('hex')
const expired = randomBytes(32).toString('hex'), disabled = randomBytes(32).toString('hex')
let checks = 0
const ok = (label: string) => { checks++; console.log('  OK ' + label) }
const rejects = async (label: string, f: () => Promise<unknown>, code: string) => {
  await assert.rejects(f, (e: unknown) => (e as { code?: string }).code === code)
  ok(label)
}

try {
  await db.exec(await readFile(new URL('./db/migrations/001_core.sql', import.meta.url), 'utf8'))
  ok('migrazione eseguita dal motore PostgreSQL')
  await db.query("INSERT INTO agenzia.agenzie(id,nome) VALUES ($1,'A'),($2,'B')", [a,b])
  await db.query("INSERT INTO agenzia.mandanti(id,agenzia_id,codice,nome) VALUES ($1,$2,'01','Mandante A1'),($3,$2,'02','Mandante A2'),($4,$5,'01','Mandante B1')", [m1,a,m2,m3,b])
  await db.query("INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome,attivo) VALUES ($1,$2,'test','user1','Lettore A',true),($3,$4,'test','user2','Lettore B',true),($5,$2,'test','user3','Disattivato',false)", [u1,a,u2,b,u3])
  await db.query("INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,'ordini.leggi'),($4,$5,$6,'ordini.leggi'),($4,$5,$6,'fatture.leggi')", [a,u1,m1,b,u2,m3])
  for (const [t,u] of [[t1,u1],[t2,u2],[disabled,u3]]) {
    await db.query("INSERT INTO agenzia.sessioni(token_hash,utente_id,scade_il) VALUES ($1,$2,now()+interval '1 hour')", [hashToken(t),u])
  }
  await db.query("INSERT INTO agenzia.sessioni(token_hash,utente_id,creata_il,scade_il) VALUES ($1,$2,now()-interval '2 hours',now()-interval '1 hour')", [hashToken(expired),u1])
  await db.query("INSERT INTO agenzia.clienti VALUES ($1,$2,'Cliente A'),($3,$2,'Cliente A2'),($4,$5,'Cliente B')",[c1,a,c2,c3,b])
  await db.query("INSERT INTO agenzia.clienti_mandanti VALUES ($1,$2,$3,$4,'0001'),($5,$2,$6,$7,'0001'),($8,$9,$10,$11,'0001')",[cm1,a,m1,c1,cm2,m2,c2,cm3,b,m3,c3])
  const insertOrder = "INSERT INTO agenzia.ordini(id,agenzia_id,mandante_id,cliente_mandante_id,numero,chiave_sorgente,data_ordine,stato,valuta,imponibile) VALUES ($1,$2,$3,$4,'001',$5,'2026-01-03','inoltrato','EUR',$6)"
  await db.query(insertOrder,[o1,a,m1,cm1,'001','120.0000'])
  await db.query(insertOrder,[o2,a,m2,cm2,'001','240.0000'])
  await db.query(insertOrder,[o3,b,m3,cm3,'001','360.0000'])
  const line = "INSERT INTO agenzia.righe_ordine(agenzia_id,mandante_id,ordine_id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,sconti_sequenza,netto_unitario,importo) VALUES ($1,$2,$3,$4,'0001-KA','Riga prova',2,'pz',100,$5,60,120)"
  await db.query(line,[a,m1,o1,1,[25,20]])
  await db.query(line,[a,m2,o2,1,[25,20]])
  await db.query(line,[b,m3,o3,1,[25,20]])
  await db.query("INSERT INTO agenzia.documenti_fatturazione(agenzia_id,mandante_id,cliente_mandante_id,chiave_sorgente,numero,data_documento,natura,valuta,imponibile,verificato) VALUES ($1,$2,$3,'F01','F01','2026-02-01','fattura','EUR',412.34,true)",[b,m3,cm3])
  const lot = id(61)
  await db.query("INSERT INTO agenzia.lotti_import(id,agenzia_id,sorgente,sha256,versione_mappatura) VALUES ($1,$2,'test',$3,'v1')",[lot,a,'f'.repeat(64)])

  await rejects('cliente di altra mandante non collegabile a ordine', () => db.query(insertOrder,[id(54),a,m1,cm2,'002',10]),'23503')
  await rejects('cliente di altra agenzia non collegabile a ordine', () => db.query(insertOrder,[id(54),a,m1,cm3,'002',10]),'23503')
  await rejects('chiave importazione ordine duplicata nel medesimo ambito', () => db.query(insertOrder,[id(54),a,m1,cm1,'001',10]),'23505')
  await rejects('ordine con NaN respinto', () => db.query(insertOrder,[id(54),a,m1,cm1,'002','NaN']),'23514')
  await rejects('riga con ambito incompatibile respinta', () => db.query(line,[a,m2,o1,2,[10]]),'23503')
  await rejects('posizione riga duplicata respinta', () => db.query(line,[a,m1,o1,1,[10]]),'23505')
  await rejects('sconto oltre 100 respinto', () => db.query(line,[a,m1,o1,2,[101]]),'23514')
  await rejects('sconto nullo respinto', () => db.query(line,[a,m1,o1,2,[null]]),'23514')
  await rejects('abilitazione inter-agenzia respinta', () => db.query("INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,'fatture.leggi')",[a,u1,m3]),'23503')
  await rejects('lotto duplicato respinto', () => db.query("INSERT INTO agenzia.lotti_import(agenzia_id,sorgente,sha256,versione_mappatura) VALUES ($1,'test',$2,'v1')",[a,'f'.repeat(64)]),'23505')

  // Stesso scope SQL del connettore remoto, ma eseguito in-process.
  const withSession: WithSession = (hash, fn) => db.transaction(async tx => {
    await tx.exec('SET LOCAL ROLE agenziapro_runtime')
    await tx.query('SELECT set_config($1,$2,true)', ['agenziapro.session_hash',hash])
    return fn(tx)
  })
  const api = createApi(withSession)
  const call = (path: string, t?: string, method = 'GET') => api(new Request('https://test.invalid'+path, {
    method, headers: t ? { authorization: 'Bearer '+t } : {},
  }))
  const status = async (label: string, path: string, code: number, t?: string, method?: string) => {
    const response = await call(path,t,method)
    assert.equal(response.status,code,label)
    ok(label)
    return response
  }
  const data = async (response: Response) => {
    const body = await response.json() as { dati: Record<string, unknown>[] }
    assert.ok(Array.isArray(body.dati))
    return body.dati
  }
  await status('health è pubblico','/health',200)
  await status('API richiede autenticazione','/api/me',401)
  await status('token casuale sconosciuto respinto','/api/me',401,randomBytes(32).toString('hex'))
  await status('token scaduto respinto','/api/me',401,expired)
  await status('utente disattivato respinto','/api/me',401,disabled)
  await status('sessione valida','/api/me',200,t1)
  const orders = await data(await status('lettura mandante autorizzata','/api/ordini?mandante='+m1,200,t1))
  assert.equal(orders.length,1); assert.equal(orders[0].id,o1)
  ok('ordine restituito appartiene al mandante autorizzato')
  await status('mandante A2 non autorizzato','/api/ordini?mandante='+m2,403,t1)
  await status('agenzia B non autorizzata','/api/ordini?mandante='+m3,403,t1)
  const lines = await data(await status('righe autorizzate','/api/ordini/'+o1+'/righe',200,t1))
  assert.equal(lines[0].codice_snapshot,'0001-KA')
  ok('codice articolo con zeri e suffisso conservato')
  await status('ID ordine altra agenzia non divulgato','/api/ordini/'+o3+'/righe',404,t1)
  await status('accesso fatturato indipendente dagli ordini','/api/fatture?mandante='+m1,403,t1)
  const billing = await data(await status('lettura documenti autorizzata','/api/fatture?mandante='+m3,200,t2))
  assert.equal(Number(billing[0].imponibile),412.34)
  ok('fattura distinta dall’imponibile ordine')
  await status('limite massimo paginazione','/api/ordini?mandante='+m1+'&limit=101',400,t1)
  await status('parametro non valido respinto','/api/ordini?mandante=%27%3B',400,t1)
  await status('nessuna scrittura esposta','/api/ordini',405,t1,'POST')
  const rows = await withSession(hashToken(t1), tx => tx.query('SELECT id FROM agenzia.ordini'))
  assert.deepEqual(rows.rows.map(r => r.id),[o1])
  ok('RLS filtra anche query senza WHERE')
  await rejects('ruolo runtime non modifica ordini', () => withSession(hashToken(t1),tx => tx.query("UPDATE agenzia.ordini SET imponibile=0")),'42501')
  await rejects('ruolo runtime non legge sessioni', () => withSession(hashToken(t1),tx => tx.query('SELECT * FROM agenzia.sessioni')),'42501')
  await rejects('ruolo runtime non legge staging', () => withSession(hashToken(t1),tx => tx.query('SELECT * FROM agenzia.record_staging')),'42501')
  const noSession = await db.transaction(async tx => {
    await tx.exec('SET LOCAL ROLE agenziapro_runtime')
    return tx.query('SELECT id FROM agenzia.ordini')
  })
  assert.equal(noSession.rows.length,0)
  ok('nessuna fuga di contesto tra transazioni')
  await db.query("DELETE FROM agenzia.abilitazioni WHERE utente_id=$1 AND mandante_id=$2",[u1,m1])
  await status('revoca privilegio agisce sulla sessione corrente','/api/ordini?mandante='+m1,403,t1)
  await db.query("UPDATE agenzia.sessioni SET revocata_il=now() WHERE token_hash=$1",[hashToken(t1)])
  await status('revoca sessione effettiva','/api/me',401,t1)
  console.log('BACKEND: '+checks+' CONTROLLI SUPERATI')
} finally {
  await db.close()
}
