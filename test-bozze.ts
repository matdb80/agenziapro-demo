import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {createApi,type WithIdentity} from './server/api'
import {nuovaBozza,type CalcoloBozza,type BozzaSalvata,type DatiBozza} from './src/lib/bozze'

const db=new PGlite()
const id=(n:number)=>'22222222-2222-4222-8222-'+String(n).padStart(12,'0')
const a=id(1),b=id(2),ma=id(11),mb=id(12),u=id(71),reader=id(72),other=id(73),limited=id(74)
let checks=0
const ok=(s:string)=>{checks++;console.log('  OK '+s)}
try{
 for(const name of ['db/migrations/001_core.sql','db/migrations/002_neon_identity.sql','db/seed-collaudo.sql','db/migrations/003_anagrafiche.sql','db/seed-anagrafiche.sql','db/migrations/004_bozze_ordini.sql','db/seed-bozze.sql'])await db.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'))
 await db.query("INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome) VALUES ($1,$2,'test','editor','Editor'),($3,$2,'test','reader','Reader'),($4,$5,'test','other','Other'),($6,$2,'test','limited','Limited')",[u,a,reader,other,b,limited])
 for(const [ag,us,m,permissions] of [[a,u,ma,['ordini.leggi','ordini.bozze','ordini.sconto_manuale','clienti.leggi','articoli.leggi']],[a,reader,ma,['ordini.leggi']],[b,other,mb,['ordini.leggi','ordini.bozze','clienti.leggi','articoli.leggi']],[a,limited,ma,['ordini.leggi','ordini.bozze','clienti.leggi','articoli.leggi']]] as const)
  for(const p of permissions)await db.query('INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,$4)',[ag,us,m,p])
 const withIdentity:WithIdentity<string>=(subject,fn,write=false)=>db.transaction(async tx=>{
  if(!write)await tx.exec('SET TRANSACTION READ ONLY')
  await tx.exec('SET LOCAL ROLE agenziapro_runtime')
  await tx.query("SELECT set_config('agenziapro.issuer','test',true),set_config('agenziapro.subject',$1,true)",[subject])
  return fn(tx)
 })
 const api=createApi(withIdentity,async h=>h.startsWith('Bearer ')?h.slice(7):null)
 const call=(path:string,method='GET',user='editor',body?:unknown)=>api(new Request('https://test.invalid'+path,{method,headers:{authorization:user?'Bearer '+user:'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}))
 const url=(suffix='',m=ma)=>'/api/bozze'+suffix+'?mandante='+m
 async function check<T=unknown>(label:string,res:Promise<Response>,status:number):Promise<T>{
  const r=await res;const j=await r.json();assert.equal(r.status,status,label+': '+JSON.stringify(j));ok(label);return j as T
 }
 const data=(qty='20',art=id(81)):DatiBozza=>({...nuovaBozza(),data_ordine:'2026-12-17',anno_listino:2026,cliente_id:id(41),righe:[{articolo_id:art,quantita:qty,sconto_manuale:null}]})
 const calc=(d:unknown,user='editor',m=ma)=>call(url('/calcola',m),'POST',user,d)
 await check('anonimo escluso',calc(data(),''),401)
 await check('lettore non calcola',calc(data(),'reader'),403)
 await check('altro mandante isolato',calc(data(),'editor',mb),403)
 await check('articolo estraneo escluso',calc(data('20',id(84))),400)
 await check('cliente estraneo escluso',calc({...data(),cliente_id:id(42)}),400)
 await check('prezzo iniettato dal client rifiutato',calc({...data(),imponibile:0}),400)
 await check('anno senza listino',calc({...data(),anno_listino:2030}),400)
 await check('quantita zero',calc(data('0')),400)
 await check('oltre tre decimali',calc(data('1.0001')),400)
 const p=await check<CalcoloBozza>('promozione soglia inclusa',calc(data()),200)
 assert.equal(p.righe[0].netto,75);assert.equal(p.imponibile,1470)
 const below=await check<CalcoloBozza>('sotto minima separata dal prezzo',calc(data('4')),200)
 assert.equal(below.righe[0].netto,90);assert.equal(below.imponibile,352.8);assert.equal(below.minime_rispettate,false)
 const threshold=await check<CalcoloBozza>('sotto soglia promo',calc(data('19')),200)
 assert.equal(threshold.righe[0].netto,90)
 const expired=await check<CalcoloBozza>('promo scaduta',calc({...data(),data_ordine:'2027-01-01'}),200)
 assert.equal(expired.righe[0].netto,90)
 const seq=await check<CalcoloBozza>('sconti sequenziali e arrotondamento',calc(data('12',id(82))),200)
 assert.equal(seq.righe[0].netto,5.703);assert.equal(seq.righe[0].importo,68.44)
 const net=await check<CalcoloBozza>('netto concordato precede promo',calc(data('1',id(83))),200)
 assert.equal(net.righe[0].netto,19)
 const manual=data('12',id(82));manual.righe[0].sconto_manuale='55'
 await check('sconto manuale senza diritto',calc(manual,'limited'),403)
 const man=await check<CalcoloBozza>('sconto manuale autorizzato',calc(manual),200)
 assert.equal(man.righe[0].netto,3.002);assert.equal(man.righe[0].importo,36.02)
 const historical=(await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows
 const body={id:id(101),revisione:0,dati:data(),versione_calcolo:p.versione_calcolo}
 const save=(d:unknown,user='editor')=>call(url(),'POST',user,d)
 await check('lettore non salva',save(body,'reader'),403)
 const saved=await check<BozzaSalvata>('salvataggio sintetico',save(body),201)
 assert.equal(saved.revisione,1)
 const retry=await check<BozzaSalvata>('retry idempotente',save(body),201)
 assert.equal(retry.numero,saved.numero)
 const open=await check<BozzaSalvata>('lettura bozza persistita',call(url('/'+saved.id)),200)
 assert.deepEqual(open.dati,data());assert.equal(open.calcolo.imponibile,1470)
 await check('lettore puo consultare',call(url('/'+saved.id),'GET','reader'),200)
 await check('altra agenzia non vede la bozza',call(url('/'+saved.id,mb),'GET','other'),404)
 const list=await check<{dati:unknown[]}>('lista isolata',call(url()),200);assert.equal(list.dati.length,1)
 const second={...body,revisione:1,dati:data('4'),versione_calcolo:below.versione_calcolo}
 await check('nuova revisione',save(second),200)
 await check('conflitto revisione obsoleta',save({...body,revisione:1}),409)
 const revisions=(await db.query<{revisione:number;calcolo:CalcoloBozza}>('SELECT revisione,calcolo FROM agenzia.revisioni_bozza ORDER BY revisione')).rows
 assert.deepEqual(revisions.map(x=>[x.revisione,x.calcolo.imponibile]),[[1,1470],[2,352.8]]);ok('snapshot delle revisioni conservati')
 await db.query('UPDATE agenzia.listini_annuali SET prezzo=110 WHERE articolo_id=$1 AND anno=2026',[id(81)])
 await check('prezzo cambiato dal momento del calcolo',save({...second,revisione:2}),409)
 await assert.rejects(withIdentity('editor',tx=>tx.query('UPDATE agenzia.bozze_ordini SET revisione=9'),true),e=>(e as {code:string}).code==='42501');ok('scrittura diretta bloccata')
 assert.deepEqual((await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows,historical);ok('storico immutato')
 assert.equal((await db.query<{n:number}>("SELECT count(*)::int AS n FROM agenzia.audit WHERE azione LIKE 'bozza.%'")).rows[0].n,2);ok('audit solo per salvataggi riusciti')
 console.log('BOZZE: '+checks+' controlli superati')
}finally{await db.close()}
