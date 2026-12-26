import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {createApi,type WithIdentity} from './server/api'
import {vuotoCliente,type Cliente} from './src/lib/anagrafiche'

const db=new PGlite()
const id=(n:number)=>'22222222-2222-4222-8222-'+String(n).padStart(12,'0')
const a=id(1),b=id(2),ma=id(11),mb=id(12),mc=id(13),ca=id(31),cma=id(41),cmb=id(42)
const u=id(71),reader=id(72),other=id(73)
let checks=0
const ok=(s:string)=>{checks++;console.log('  OK '+s)}
try{
  for(const name of ['db/migrations/001_core.sql','db/migrations/002_neon_identity.sql','db/seed-collaudo.sql','db/migrations/003_anagrafiche.sql','db/migrations/008_email_referenti.sql','db/migrations/010_codici_cliente.sql','db/migrations/015_famiglie.sql'])await db.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'))
  await db.query("UPDATE agenzia.clienti_mandanti SET pagamento='Termine storico' WHERE id=$1",[cma])
  await db.exec(await readFile(new URL('./db/migrations/012_condizioni_clienti.sql',import.meta.url),'utf8'))
  await db.query("INSERT INTO agenzia.mandanti(id,agenzia_id,codice,nome) VALUES ($1,$2,'TEST-C','Mandante C')",[mc,a])
  await db.query("INSERT INTO agenzia.clienti_mandanti(agenzia_id,mandante_id,cliente_id,codice_cliente,ragione_sociale) VALUES ($1,$2,$3,'0001','Condiviso C')",[a,mc,ca])
  await db.query("INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome) VALUES ($1,$2,'test','editor','Editor'),($3,$2,'test','reader','Reader'),($4,$5,'test','other','Other')",[u,a,reader,other,b])
  await db.query("INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,'clienti.leggi'),($1,$2,$3,'clienti.scrivi'),($1,$2,$3,'articoli.leggi'),($1,$4,$3,'clienti.leggi'),($5,$6,$7,'clienti.leggi'),($5,$6,$7,'clienti.scrivi')",[a,u,ma,reader,b,other,mb])
  await db.query("INSERT INTO agenzia.articoli(agenzia_id,mandante_id,codice,descrizione,famiglia) VALUES ($1,$2,'0001-A','Articolo A','Fam.1'),($3,$4,'0001-B','Privato B','Fam.1')",[a,ma,b,mb])
  const withIdentity:WithIdentity<string>=(subject,fn)=>db.transaction(async tx=>{
    await tx.exec('SET LOCAL ROLE agenziapro_runtime')
    await tx.query("SELECT set_config('agenziapro.issuer','test',true),set_config('agenziapro.subject',$1,true)",[subject])
    return fn(tx)
  })
  const api=createApi(withIdentity,async h=>h.startsWith('Bearer ')?h.slice(7):null)
  const call=(path:string,method='GET',user='editor',body?:unknown)=>api(new Request('https://test.invalid'+path,{method,headers:{authorization:user?'Bearer '+user:'','content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}))
  const cli=(mandante=ma,client='')=>'/api/clienti'+(client?'/'+client:'')+'?mandante='+mandante
  const contatti=[{nome:'Acquisti',email:'ordini@example.org'},{nome:'',email:'info@example.org'}]
  const data={...vuotoCliente(),email_referenti:contatti,partita_iva:'12345678901',ragione_sociale:'Cliente prova',email:'test@example.invalid',citta:'Belluno'}
  async function check(label:string,response:Promise<Response>,status:number){
    const r=await response;const json=await r.json() as {id:string;revisione:number;codice_cliente:string;attivo:boolean;dati:Record<string,unknown>[]};assert.equal(r.status,status,label+': '+JSON.stringify(json));ok(label);return json
  }
  await check('anonimo non accede',call(cli(),'GET',''),401)
  const list=await check('scheda esistente migrata',call(cli()),200)
  assert.equal(list.dati.length,1);assert.equal(list.dati[0].codice_cliente,'0001')
  const perms=await check('permessi anagrafiche separati',call('/api/mandanti?anagrafiche=1'),200)
  assert.deepEqual(perms.dati.map((m:Record<string,unknown>)=>[m.clienti,m.scrivi_clienti,m.articoli]),[[true,true,true]])
  await check('cliente altro mandante della stessa agenzia',call(cli(mc)),403)
  await check('cliente altra agenzia',call(cli(mb)),403)
  await check('ID estraneo non divulgato',call(cli(ma,cmb)),404)
  await check('lettore non crea',call(cli(),'POST','reader',{dati:data,revisione:null}),403)
  await check('codice manuale vietato',call(cli(),'POST','editor',{dati:{...data,codice_cliente:'0002'},revisione:null}),400)
  for(const field of ['partita_iva','ragione_sociale']){
    await check(field+' obbligatoria',call(cli(),'POST','editor',{dati:{...data,[field]:'   '},revisione:null}),400)
  }
  await check('email malformata',call(cli(),'POST','editor',{dati:{...data,email:'x'},revisione:null}),400)
  await check('campi fuori schema',call(cli(),'POST','editor',{dati:{...data,agenzia_id:b},revisione:null}),400)
  for(const email of ['non-valida','TEST@example.invalid','ORDINI@example.org']){
    await check('referente errato o doppio '+email,call(cli(),'POST','editor',{dati:{...data,email_referenti:[...contatti,{nome:'',email}]},revisione:null}),400)
  }
  const created=await check('nuovo cliente',call(cli(),'POST','editor',{dati:data,revisione:null}),201)
  const saved=await check('lettura dopo salvataggio',call(cli(ma,created.id)),200)
  assert.deepEqual(Reflect.get(saved,'email_referenti'),contatti)
  assert.equal(Reflect.get(saved,'email'),data.email)
  assert.equal(saved.revisione,1);assert.equal(saved.codice_cliente,'0002')
  assert.equal(created.codice_cliente,'0002')
  await check('codice non modificabile',call(cli(ma,created.id),'PUT','editor',{dati:{...data,codice_cliente:'0003'},revisione:1}),400)
  assert.equal((await db.query<{n:number}>('SELECT count(*)::integer AS n FROM agenzia.clienti')).rows[0].n,3)
  await check('parte interna del nome senza distinzione maiuscole',call(cli()+'&q=eNtE%20pr'),200).then(x=>assert.equal(x.dati[0].id,created.id))
  await check('spazi e punti interni',call(cli()+'&q=ente.%20%20pr'),200).then(x=>assert.equal(x.dati[0].id,created.id))
  await check('ricerca città',call(cli()+'&q=belluno'),200).then(x=>assert.equal(x.dati.length,1))
  await check('ricerca letterale percentuale',call(cli()+'&q=%25'),200).then(x=>assert.equal(x.dati.length,0))
  await check('modifica di lettore bloccata',call(cli(ma,created.id),'PUT','reader',{dati:data,revisione:1}),403)
  await check('modifica ID estraneo bloccata',call(cli(ma,cmb),'PUT','editor',{dati:data,revisione:1}),404)
  await check('modifica concorrente: primo salvataggio',call(cli(ma,created.id),'PUT','editor',{dati:{...data,email_referenti:undefined,attivo:false},revisione:1}),200)
  await check('modifica concorrente: revisione obsoleta',call(cli(ma,created.id),'PUT','editor',{dati:data,revisione:1}),409)
  const updated=await check('revisione e stato persistiti',call(cli(ma,created.id)),200)
  assert.equal(updated.revisione,2);assert.equal(updated.attivo,false)
  await check('modifica rapporto commerciale',call(cli(ma,cma),'PUT','editor',{dati:{...data,codice_cliente:'0001',ragione_sociale:'Modificato A'},revisione:1}),200)
  assert.equal((await db.query<{ragione_sociale:string}>('SELECT ragione_sociale FROM agenzia.clienti_mandanti WHERE mandante_id=$1',[mc])).rows[0].ragione_sociale,'Condiviso C')
  ok('rapporto condiviso non alterato')
  const audit=(await db.query<{azione:string}>("SELECT azione,dettagli FROM agenzia.audit ORDER BY istante,id")).rows
  assert.equal(audit.length,3);assert.ok(audit.some(r=>r.azione==='cliente.creato'));ok('audit transazionale delle sole modifiche riuscite')
  await check('catalogo filtrato per famiglia',call('/api/articoli?mandante='+ma+'&q=Fam.1'),200).then(x=>assert.equal(x.dati[0].codice,'0001-A'))
  await check('catalogo mandante estraneo',call('/api/articoli?mandante='+mb),403)
  await check('catalogo non ereditato dal permesso clienti',call('/api/articoli?mandante='+ma,'GET','reader'),403)
  await check('ordini ancora non scrivibili',call('/api/ordini?mandante='+ma,'POST','editor',{}),405)
  await assert.rejects(withIdentity('editor',tx=>tx.query("UPDATE agenzia.clienti_mandanti SET note='bypass'")),e=>(e as {code:string}).code==='42501');ok('nessuna scrittura diretta dal ruolo runtime')
  await assert.rejects(withIdentity('reader',tx=>tx.query('SELECT agenzia.salva_cliente($1,NULL,NULL,$2::jsonb)',[ma,JSON.stringify(data)])),e=>(e as {code:string}).code==='42501');ok('funzione SQL rifiuta lettore')
  await assert.rejects(withIdentity('editor',tx=>tx.query('SELECT * FROM agenzia.audit')),e=>(e as {code:string}).code==='42501');ok('audit non esposto al ruolo runtime')
  assert.deepEqual(Reflect.get(updated,'email_referenti'),contatti)
  await check('rimozione referente',call(cli(ma,created.id),'PUT','editor',{dati:{...data,attivo:false,email_referenti:contatti.slice(1)},revisione:2}),200)
  await check('solo attivi prima del limite',call(cli()+'&attivi=1&limit=1'),200).then(x=>assert.equal(x.dati[0].id,cma))
  await check('solo attivi, esclusione chiusi',call(cli()+'&attivi=1&q=prova'),200).then(x=>assert.equal(x.dati.length,0))
  const dopo=await check('rilettura contatti',call(cli(ma,created.id)),200)
  assert.deepEqual(Reflect.get(dopo,'email_referenti'),contatti.slice(1))
  const next=await check('progressivo automatico anche dopo disattivazione',call(cli(),'POST','editor',{dati:{...data,codice_cliente:undefined},revisione:null}),201)
  assert.equal(next.codice_cliente,'0003')
  const pag='/api/pagamenti?mandante='+ma
  const modalita={id:null,revisione:null,descrizione:'Bonifico 60 gg',attiva:true}
  const create=(dati:typeof data)=>call(cli(),'POST','editor',{dati,revisione:null})
  const modalitaList=await check('anagrafica comprende le scelte iniziali e lo storico',call(pag),200)
  assert.deepEqual(modalitaList.dati.map(m=>m.descrizione).sort(),['Anticipato','Merce pronta','Ri.Ba 30gg fine mese','Termine storico'])
  assert.equal((await db.query('SELECT id FROM agenzia.modalita_pagamento WHERE mandante_id=$1',[mc])).rows.length,3)
  await check('pagamenti: lettura senza scrittura',call(pag,'GET','reader'),200)
  await check('pagamenti: modifica vietata al lettore',call(pag,'POST','reader',modalita),403)
  await check('pagamenti: mandante non autorizzata',call(pag.replace(ma,mc)),403)
  await check('pagamenti: altra agenzia',call(pag,'GET','other'),403)
  await check('pagamenti: nessun accesso anonimo',call(pag,'GET',''),401)
  const pm=await check('nuova modalità',call(pag,'POST','editor',modalita),201)
  await check('duplicato con spazi e maiuscole',call(pag,'POST','editor',{...modalita,descrizione:' BONIFICO    60 GG '}),409)
  await check('modalità senza nome',call(pag,'POST','editor',{...modalita,descrizione:'  '}),400)
  const rev={...modalita,id:pm.id,revisione:1,attiva:false}
  await check('id pagamento di altra agenzia',call(pag.replace(ma,mb),'POST','other',rev),404)
  const franco={...data,porto:'Franco' as const,sopra_euro:'1.250,75',pagamento:modalita.descrizione}
  const prova=await check('porto franco e pagamento personalizzato',create(franco),201)
  const scheda=()=>call(cli(ma,prova.id)).then(r=>r.json() as Promise<Cliente>)
  const registrata=await scheda()
  assert.equal(registrata.sopra_euro,'1250.75');assert.equal(registrata.porto,'Franco');assert.equal(registrata.pagamento,modalita.descrizione)
  await check('disattivazione',call(pag,'POST','editor',rev),200)
  await check('revisione superata del pagamento',call(pag,'POST','editor',rev),409)
  await check('non si assegna una modalità disattivata',create(franco),409)
  await check('nessun testo libero fuori catalogo',create({...data,pagamento:'X'}),409)
  await check('modalità storica mantenuta senza i nuovi campi',call(cli(ma,prova.id),'PUT','editor',{dati:{...franco,porto:undefined,sopra_euro:undefined},revisione:1}),200)
  assert.equal((await scheda()).sopra_euro,'1250.75')
  await check('aggiornamento della descrizione e riattivazione',call(pag,'POST','editor',{...rev,revisione:2,attiva:true,descrizione:'Bonifico a 60 gg'}),200)
  assert.equal((await scheda()).pagamento,modalita.descrizione)
  await check('porto senza soglia e pagamento attivo',call(cli(ma,prova.id),'PUT','editor',{dati:{...data,porto:'Addebito in fattura',pagamento:'Anticipato'},revisione:2}),200)
  assert.equal((await scheda()).sopra_euro,'')
  await check('porto assegnato',create({...data,porto:'Assegnato'}),201)
  await check('porto franco incondizionato',create({...data,porto:'Franco'}),201)
  await check('porto errato',call(cli(),'POST','editor',{dati:{...data,porto:'Franco? '},revisione:null}),400)
  await check('soglia non per assegnato',create({...data,porto:'Assegnato',sopra_euro:'150'}),400)
  for(const s of ['-1','1,234','12.345','abc','1234567890123','1.2,3'])await check('soglia non valida '+s,create({...data,porto:'Franco',sopra_euro:s}),400)
  await assert.rejects(withIdentity('editor',tx=>tx.query("UPDATE agenzia.modalita_pagamento SET attiva=false")),e=>(e as {code:string}).code==='42501')
  await assert.rejects(withIdentity('reader',tx=>tx.query("SELECT agenzia.salva_modalita($1,NULL,NULL,'Nuovo',true)",[ma])),e=>(e as {code:string}).code==='42501')
  assert.equal((await withIdentity('editor',tx=>tx.query('SELECT id FROM agenzia.modalita_pagamento WHERE mandante_id<>$1',[ma]))).rows.length,0)
  assert.equal((await db.query("SELECT id FROM agenzia.audit WHERE azione LIKE 'pagamento.%'")).rows.length,3)
  await db.query("DELETE FROM agenzia.abilitazioni WHERE utente_id=$1 AND privilegio='clienti.scrivi'",[u])
  await check('revoca scrittura immediata',call(cli(),'POST','editor',{dati:data,revisione:null}),403)
  console.log('ANAGRAFICHE: '+checks+' controlli superati')
}finally{await db.close()}
