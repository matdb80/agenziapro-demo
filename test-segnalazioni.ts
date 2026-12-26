import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {createApi,type WithIdentity} from './server/api'
import {codiceTicket} from './src/lib/segnalazioni'
const db=new PGlite()
const id=(n:number)=>'22222222-2222-4222-8222-'+String(n).padStart(12,'0')
const a=id(1),b=id(2),ma=id(11),mb=id(12),u=id(71),reader=id(72),other=id(73),limited=id(74)
let checks=0
const ok=(s:string)=>{checks++;console.log('  OK '+s)}
try{
 for(const name of ['db/migrations/001_core.sql','db/migrations/002_neon_identity.sql','db/seed-collaudo.sql','db/migrations/003_anagrafiche.sql','db/seed-anagrafiche.sql','db/migrations/004_bozze_ordini.sql','db/seed-bozze.sql','db/migrations/005_consultazioni.sql','db/migrations/006_scaglioni.sql','db/migrations/007_registro_email.sql','db/migrations/008_email_referenti.sql','db/migrations/009_repository_archivio.sql','db/migrations/010_codici_cliente.sql','db/migrations/011_anagrafica_mandanti.sql','db/migrations/012_condizioni_clienti.sql','db/migrations/013_bozze_estese.sql','db/migrations/014_segnalazioni.sql','db/migrations/015_famiglie.sql','db/migrations/016_scheda_esportazioni.sql'])await db.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'))
 await db.query("INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome) VALUES ($1,$2,'test','editor','Editor'),($3,$2,'test','reader','Reader'),($4,$5,'test','other','Other'),($6,$2,'test','limited','Limited')",[u,a,reader,other,b,limited])
 for(const [ag,us,m,permissions] of [[a,u,ma,['clienti.scrivi','ordini.leggi','ordini.bozze','ordini.sconto_manuale','clienti.leggi','articoli.leggi']],[a,reader,ma,['ordini.leggi']],[b,other,mb,['ordini.leggi','ordini.bozze','clienti.leggi','articoli.leggi']],[a,limited,ma,['ordini.leggi','ordini.bozze','clienti.leggi','articoli.leggi']]] as const)
  for(const p of permissions)await db.query('INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,$4)',[ag,us,m,p])
 const withIdentity:WithIdentity<string>=(subject,fn,write=false)=>db.transaction(async tx=>{
  if(!write)await tx.exec('SET TRANSACTION READ ONLY')
  await tx.exec('SET LOCAL ROLE agenziapro_runtime')
  await tx.query("SELECT set_config('agenziapro.issuer','test',true),set_config('agenziapro.subject',$1,true)",[subject])
  return fn(tx)
 })
 const api=createApi(withIdentity,async h=>h.startsWith('Bearer ')?h.slice(7):null)
 const call=(path:string,method='GET',user='editor',body?:unknown)=>api(new Request('https://test.invalid'+path,{method,headers:{authorization:user?'Bearer '+user:'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}))
 async function check<T=unknown>(label:string,res:Promise<Response>,status:number):Promise<T>{
  const r=await res;const j=await r.json();assert.equal(r.status,status,label+': '+JSON.stringify(j));ok(label);return j as T
 }
 await db.query('INSERT INTO agenzia.gestori_segnalazioni VALUES ($1,$2),($3,$4)',[a,u,b,other])
 const url='/api/segnalazioni'
 const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 const input={id:id(701),mandante_id:ma,pagina:'Order entry',cliente:'0001',ordine:'B-08',tipo:'errore',criticita:'bloccante',titolo:'Prova',descrizione:'Verifica salvataggio',immagine:image}
 const post=(body:unknown,user='reader')=>call(url,'POST',user,body)
 const change=(azione:string,revisione=1,user='editor')=>call(url,'PUT',user,{id:input.id,azione,revisione})
 type Row={esportazioni:number|null;numero:string;autore:string;stato:string;immagine?:string;ordine:string;mandante:string}
 type List={dati:Row[];gestore:boolean;altre:boolean}
 await check('accesso anonimo escluso',call(url,'GET',''),401)
 await check('metodo non valido',call(url,'DELETE'),405)
 await check('utente non abilitato',post(input,'missing'),401)
 await check('mandante estranea esclusa',post({...input,mandante_id:mb}),403)
 await check('identità dal client rifiutata',post({...input,autore:'Admin'}),400)
 await check('stato dal client rifiutato',post({...input,stato:'rilasciata'}),400)
 await check('screenshot non valido',post({...input,immagine:'data:image/png;base64,QUJD'}),400)
 await check('screenshot troppo grande',post({...input,immagine:image+'a'.repeat(410000)}),400)
 await check('titolo obbligatorio',post({...input,titolo:'   '}),400)
 const ticket=await check<Row>('apertura con allegato',post(input),201)
 assert.equal(codiceTicket(ticket.numero),'AP-000001')
 assert.equal((await check<Row>('ripetizione idempotente',post(input),200)).numero,ticket.numero)
 await check('contenuto diverso con stessa chiave',post({...input,descrizione:'Altro'}),409)
 await check('nessuna mandante selezionata e nessun allegato',post({...input,id:id(702),mandante_id:null,immagine:null,criticita:'normale'},'limited'),201)
 const mine=await check<List>('solo segnalazioni personali',call(url,'GET','reader'),200)
 assert.equal(mine.dati.length,1);assert.equal(mine.dati[0].autore,'Reader')
 assert.equal(mine.dati[0].immagine,undefined);assert.equal(mine.dati[0].ordine,'B-08')
 assert.equal(mine.dati[0].mandante,'Mandante sintetico A');assert.equal(mine.gestore,false)
 const registro=url+'?ambito=registro'
 await check('registro riservato',call(registro,'GET','reader'),403)
 const global=await check<List>('gestore agenzia',call(registro),200)
 assert.equal(global.dati.length,2);assert.equal(global.gestore,true)
 assert.equal((await check<List>('altra agenzia isolata',call(registro,'GET','other'),200)).dati.length,0)
 const exportFile=(file:number,tickets:string[],user='editor')=>call(url+'?esportazione=1','POST',user,{id:id(file),tickets})
 const conteggi=async()=>((await (await call(registro)).json()) as List).dati.map(r=>r.esportazioni)
 assert.deepEqual(await conteggi(),[0,0])
 await check('esportazione solo gestore',exportFile(801,[input.id],'reader'),403)
 await check('nessuna esportazione tra agenzie',exportFile(801,[input.id],'other'),409)
 await check('nessun incremento parziale',exportFile(801,[input.id,id(703)]),409)
 assert.deepEqual(await conteggi(),[0,0])
 await check('conteggio per il solo ticket esportato',exportFile(801,[input.id]),200)
 await check('ripetizione senza duplicati',exportFile(801,[input.id]),200)
 assert.deepEqual(await conteggi(),[0,1])
 await check('secondo file con due ticket',exportFile(802,[input.id,id(702)]),200)
 assert.deepEqual(await conteggi(),[1,2])
 assert.equal(mine.dati[0].esportazioni,null)
 const detail=url+'?id='+input.id
 assert.equal((await check<Row>('immagine del mittente',call(detail,'GET','reader'),200)).immagine,image)
 await check('allegato privato',call(detail,'GET','limited'),404)
 await check('allegato isolato per agenzia',call(detail+'&ambito=registro','GET','other'),404)
 await check('aggiornamento solo gestore',change('in_lavorazione',1,'reader'),403)
 await check('aggiornamento interagenzia respinto',change('in_lavorazione',1,'other'),409)
 await check('cambio stato',change('in_lavorazione'),200)
 await check('conflitto versione precedente',change('cancella'),409)
 const filtro=await check<List>('stato aggiornato per autore',call(url+'?stato=in_lavorazione','GET','reader'),200)
 assert.equal(filtro.dati[0].stato,'in_lavorazione')
 assert.equal((await check<List>('filtro criticità',call(registro+'&criticita=bloccante'),200)).dati.length,1)
 const queue=async()=>db.query("SELECT numero FROM agenzia.segnalazioni WHERE criticita='bloccante' AND avviso_inviato_il IS NULL AND annullata_il IS NULL")
 assert.equal((await queue()).rows.length,1);ok('solo un avviso per ticket bloccante')
 await assert.rejects(withIdentity('reader',tx=>tx.query('INSERT INTO agenzia.gestori_segnalazioni VALUES ($1,$2)',[a,reader]),true))
 await assert.rejects(withIdentity('editor',tx=>tx.query('UPDATE agenzia.segnalazioni SET avviso_inviato_il=now()'),true))
 assert.equal((await withIdentity('reader',tx=>tx.query('SELECT id FROM agenzia.segnalazioni'))).rows.length,1)
 ok('isolamento nel database e nessuna promozione o invio simulato')
 await check('cancellazione logica',change('cancella',2),200)
 await check('immagine rimossa dal registro',call(detail+'&ambito=registro'),404)
 assert.equal((await queue()).rows.length,0)
 assert.equal((await check<List>('registro senza cancellate',call(registro),200)).dati.length,1)
 assert.equal((await check<List>('rimosso anche dallo storico personale',call(url,'GET','reader'),200)).dati.length,0)
 assert.equal((await db.query('SELECT id FROM agenzia.segnalazioni')).rows.length,2)
 await check('esclusione ticket cancellato',exportFile(803,[input.id]),409)
 const scheda='/api/scheda-articolo?mandante='+ma+'&articolo='+id(81)
 const mia=scheda+'&ambito=cliente&cliente='+id(41),tutte=scheda+'&ambito=mandante'
 await check('ambito obbligatorio',call(scheda),400)
 await check('cliente obbligatorio',call(scheda+'&ambito=cliente'),400)
 await check('accesso limitato alla scheda',call(tutte,'GET','reader'),403)
 await check('mandante estranea',call(tutte,'GET','other'),403)
 await check('cliente estraneo',call(mia.replace(id(41),id(42))),404)
 await check('articolo estraneo',call(tutte.replace(id(81),id(84))),404)
 await db.query(`INSERT INTO agenzia.clienti_mandanti(id,agenzia_id,mandante_id,cliente_id,codice_cliente,ragione_sociale)
   VALUES($1,$2,$3,$4,'0002','Secondo')`,[id(43),a,ma,id(31)])
 await db.query(`INSERT INTO agenzia.condizioni_riga(agenzia_id,mandante_id,cliente_id,famiglia,tipo,valore,dal,al)
   VALUES($1,$2,$3,'Famiglia prova 1','speciale_netto',42,NULL,NULL),
   ($1,$2,NULL,'Famiglia prova 1','promo_netto',17,current_date-2,current_date+2),
   ($1,$2,NULL,'Famiglia prova 1','promo_netto',18,current_date-4,current_date-2),
   ($1,$2,NULL,'Famiglia prova 1','promo_netto',19,current_date+2,current_date+4)`,[a,ma,id(43)])
 await db.query(`INSERT INTO agenzia.scaglioni VALUES ($1,$2,$3,$4,1,'[{"soglia":50,"tipo":"extra","valore":8}]')`,[a,ma,id(43),id(81)])
 type Scheda={listini:unknown[];promo:{valore:number;ambito:string}[];totale:number;clienti:{codice:string;condizioni:{valore:number}[];fasce:{valore:number}[];sconto_riga:number}[]}
 const singola=await check<Scheda>('cliente, famiglia, promozioni valide oggi',call(mia),200)
 assert.deepEqual(singola.promo.filter(x=>x.ambito==='Famiglia').map(x=>x.valore),[17])
 assert.equal(singola.listini.length,3);assert.equal(singola.totale,1)
 assert.equal(singola.clienti[0].sconto_riga,10);assert.equal(singola.clienti[0].fasce.length,0)
 const tutti=await check<Scheda>('altro cliente con netto e scaglione',call(tutte),200)
 assert.equal(tutti.totale,2)
 const secondo=tutti.clienti.find(c=>c.codice==='0002')!
 assert.equal(secondo.condizioni[0].valore,42);assert.equal(secondo.fasce[0].valore,8)
 assert.equal((await check<Scheda>('paginazione condizioni',call(tutte+'&offset=1'),200)).clienti.length,1)
 console.log('SEGNALAZIONI: '+checks+' controlli superati')
}finally{await db.close()}
