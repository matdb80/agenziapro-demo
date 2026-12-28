import {daArchivio,type RigaStorica,variazione,variazioneVendita,scontoRigaStorica} from './src/lib/storico'
import {MAX_RIGHE_BOZZA} from './src/lib/bozze'
import {nuovaDitta,type SchedaDitta,type Mandante} from './src/lib/mandanti'
import {valuta,applicata,prezzo,verificaFasce} from './src/lib/fasce'
import assert from 'node:assert/strict'
import {istituzionale,stagione,temi,type Aspetto} from './src/lib/aspetto'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {createApi,type WithIdentity} from './server/api'
import {nuovaBozza,type CalcoloBozza,type BozzaSalvata,type DatiBozza} from './src/lib/bozze'
import {pdfBozza} from './src/lib/pdf-bozza'
import {insertAt,fingerprint,sortRows} from './src/lib/order-entry'
import {mkdirSync,writeFileSync} from 'node:fs'

const db=new PGlite()
const id=(n:number)=>'22222222-2222-4222-8222-'+String(n).padStart(12,'0')
const a=id(1),b=id(2),ma=id(11),mb=id(12),u=id(71),reader=id(72),other=id(73),limited=id(74)
let checks=0
const ok=(s:string)=>{checks++;console.log('  OK '+s)}
try{
 for(const name of ['db/migrations/001_core.sql','db/migrations/002_neon_identity.sql','db/seed-collaudo.sql','db/migrations/003_anagrafiche.sql','db/seed-anagrafiche.sql','db/migrations/004_bozze_ordini.sql','db/seed-bozze.sql','db/migrations/005_consultazioni.sql','db/migrations/006_scaglioni.sql','db/migrations/007_registro_email.sql','db/migrations/008_email_referenti.sql','db/migrations/009_repository_archivio.sql','db/migrations/010_codici_cliente.sql','db/migrations/011_anagrafica_mandanti.sql','db/migrations/012_condizioni_clienti.sql','db/migrations/013_bozze_estese.sql','db/migrations/015_famiglie.sql','db/migrations/017_campagne.sql','db/migrations/020_logo_mandante.sql','db/migrations/021_consultazione_commerciale.sql','db/migrations/023_fasce_migliorative.sql','db/migrations/024_protezione_prezzi.sql','db/migrations/025_identita_clienti.sql','db/migrations/026_reinvii.sql','db/migrations/027_preferiti.sql','db/migrations/028_promemoria.sql','db/migrations/029_area_promemoria.sql','db/migrations/030_profili.sql','db/migrations/031_originali_ordine.sql'])await db.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'))
 await db.query("INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome) VALUES ($1,$2,'test','editor','Editor'),($3,$2,'test','reader','Reader'),($4,$5,'test','other','Other'),($6,$2,'test','limited','Limited')",[u,a,reader,other,b,limited])
 await db.query("UPDATE agenzia.utenti SET profilo='agente_admin' WHERE id=$1",[u])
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
 const url=(suffix='',m=ma)=>'/api/bozze'+suffix+'?mandante='+m
 async function check<T=unknown>(label:string,res:Promise<Response>,status:number):Promise<T>{
  const r=await res;const j=await r.json();assert.equal(r.status,status,label+': '+JSON.stringify(j));ok(label);return j as T
 }
 {
  await db.exec(await readFile(new URL('./db/migrations/032_aspetto_profilo.sql',import.meta.url),'utf8'))
  const path='/api/aspetto',leggi=(who:string)=>call(path,'GET',who)
  const put=(d:unknown,who='editor')=>call(path,'PUT',who,d)
  const scelta={tema:'auto',movimento:false,versione:0}
  await check('tema richiede la sessione',leggi(''),401)
  await check('nessuna scrittura senza sessione',put(scelta,''),401)
  await check('nessun POST per il profilo',call(path,'POST','editor',scelta),405)
  assert.deepEqual(await check('tema iniziale istituzionale',leggi('editor'),200),istituzionale)
  await check('valore di tema sconosciuto',put({...scelta,tema:'nuovo'}),400)
  await check('identità imposta dal client esclusa',put({...scelta,utente_id:reader}),400)
  await check('preferenza personale',put(scelta),200)
  await check('conflitto sul primo salvataggio',put(scelta),409)
  assert.deepEqual(await check('rilettura da altro dispositivo',leggi('editor'),200),{...scelta,versione:1})
  for(const who of ['reader','other'])assert.deepEqual(await check('nessuna preferenza altrui',leggi(who),200),istituzionale)
  await check('anche un lettore sceglie il proprio tema',put(scelta,'reader'),200)
  let versione=1
  for(const tema of temi){
    const aggiornato=await check<Aspetto>('tema '+tema,put({tema,versione,movimento:true}),200)
    assert.equal(aggiornato.versione,++versione)
    assert.equal(aggiornato.tema,tema)
  }
  await check('protegge modifiche concorrenti',put({...scelta,versione:1}),409)
  assert.deepEqual((await withIdentity('reader',tx=>tx.query('SELECT tema FROM agenzia.aspetto_profilo'))).rows,[{tema:'auto'}])
  assert.equal((await withIdentity('other',tx=>tx.query('SELECT tema FROM agenzia.aspetto_profilo'))).rows.length,0)
  assert.deepEqual(Array.from({length:12},(_,i)=>stagione(new Date(Date.UTC(2026,i,15)))),
   ['inverno','inverno','primavera','primavera','primavera','estate','estate','estate','autunno','autunno','autunno','inverno'])
  assert.equal(stagione(new Date('2026-02-28T22:59:59Z')),'inverno')
  assert.equal(stagione(new Date('2026-02-28T23:00:00Z')),'primavera')
  assert.equal(stagione(new Date('2026-08-31T22:00:00Z')),'autunno')
  ok('stagioni per mese e fuso italiano')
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
 await check('ordine storico 48 righe intere',calc({...data(),righe:Array.from({length:48},()=>data().righe[0])}),200)
 const p=await check<CalcoloBozza>('promozione soglia inclusa',calc(data()),200)
 assert.equal(p.righe[0].netto,75);assert.equal(p.imponibile,1470)
 for(const [tipo,valore] of [['promo_netto',95],['promo_pct',90],['promo_pct',95]]){
  await db.query('UPDATE agenzia.condizioni_riga SET tipo=$1,valore=$2 WHERE id=$3',[tipo,valore,id(91)])
  const r=await check<CalcoloBozza>('promo storica non migliorativa ignorata '+valore,calc(data()),200)
  assert.equal(r.righe[0].netto,90);assert.ok(r.righe[0].avviso)
 }
 await db.query("UPDATE agenzia.condizioni_riga SET tipo='promo_pct',valore=15 WHERE id=$1",[id(91)])
 await check('totale arrotondato a zero',calc({...data('0.001',id(82)),righe:[{...data('0.001',id(82)).righe[0],sconto_manuale:'99'}]}),400)
 const pref='/api/preferiti'
 const link={nome:'',url:'esempio.it/catalogo'}
 type Segnalibro={nome:string;url:string;id:string;revisione:number}
 await check('preferiti con sessione obbligatoria',call(pref,'GET',''),401)
 for(const url of ['javascript:alert(1)','data:text/html,test','file:///test','https://nome:password@example.org','//example.org']){
  await check('indirizzo non valido escluso',call(pref,'POST','editor',{...link,url}),400)
 }
 const creato=await check<Segnalibro>('link senza nome',call(pref,'POST','editor',link),201)
 assert.equal(creato.nome,'esempio.it');assert.equal(creato.url,'https://esempio.it/catalogo')
 await check('duplicato ignorato',call(pref,'POST','editor',{...link,url:creato.url}),409)
 await check('nessuna suddivisione per ditta',call(pref,'POST','editor',{...link,mandante:ma}),400)
 const elencoLink=async (user:string,query='')=>(await check<{dati:Segnalibro[]}>('elenco personale',call(pref+query,'GET',user),200)).dati
 assert.deepEqual(await elencoLink('reader'),[]);assert.deepEqual(await elencoLink('other'),[])
 assert.deepEqual(await elencoLink('editor','?mandante='+mb),[creato])
 const elimina={id:creato.id,revisione:1,elimina:true}
 await check('rimozione altrui esclusa',call(pref,'PUT','reader',elimina),409)
 await check('modifica altrui esclusa',call(pref,'PUT','other',creato),409)
 await check('stesso link per altro utente',call(pref,'POST','reader',link),201)
 const modificatoLink=await check<Segnalibro>('rinomina preferito',call(pref,'PUT','editor',{...creato,nome:'Catalogo'}),200)
 assert.equal(modificatoLink.revisione,2);assert.equal(modificatoLink.nome,'Catalogo')
 await check('rimozione obsoleta respinta',call(pref,'PUT','editor',elimina),409)
 await check('rimozione personale',call(pref,'PUT','editor',{...elimina,revisione:2}),200)
 assert.deepEqual(await elencoLink('editor'),[]);assert.equal((await elencoLink('reader')).length,1)
 const hist='/api/storico-articolo?mandante='+ma+'&cliente='+id(41)+'&articolo='+id(81)
 const storico=await check<{dati:{numero:string;netto_unitario:string}[]}>('storico cliente-articolo con codice snapshot',call(hist),200)
 assert.equal(storico.dati.length,1);assert.equal(storico.dati[0].numero,'TEST-001');assert.equal(Number(storico.dati[0].netto_unitario),60)
 await check('storico senza permesso catalogo escluso',call(hist,'GET','reader'),403)
 await check('storico mandante estraneo escluso',call(hist.replace(ma,mb)),403)
 const zero=await check<{dati:unknown[]}>('storico articolo estraneo non esposto',call(hist.replace(id(81),id(84))),200);assert.equal(zero.dati.length,0)
 const zeroClient=await check<{dati:unknown[]}>('storico cliente estraneo non esposto',call(hist.replace(id(41),id(42))),200);assert.equal(zeroClient.dati.length,0)
 await db.query("INSERT INTO agenzia.righe_ordine(agenzia_id,mandante_id,ordine_id,articolo_id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,netto_unitario,importo) VALUES ($1,$2,$3,$4,2,'0002-A','Sintetico seconda riga',2,'pz',8,7,14),($1,$2,$3,$5,3,'0003-A','Altra famiglia',1,'pz',25,20,20)",[a,ma,id(51),id(82),id(83)])
 const family=await check<{dati:{codice_snapshot:string}[]}>('confronto famiglia esclude articolo stesso e altre famiglie',call(hist+'&confronto=famiglia'),200)
 assert.deepEqual(family.dati.map(x=>x.codice_snapshot),['0002-A'])
 const broad=await check<{dati:{codice_snapshot:string}[]}>('confronto mandante isolato',call(hist+'&ambito=mandante'),200);assert.equal(broad.dati.length,1)
 await check('filtro storico non valido',call(hist+'&confronto=altro'),400)
 const prices='/api/listini-articolo?mandante='+ma+'&articolo='+id(81)+'&cliente='+id(41)
 const lists=await check<{listini:{anno:number;prezzo:number}[];generali:{sconto_riga:number};condizioni:{tipo:string}[]}>('listini annuali e condizioni del cliente',call(prices),200)
 assert.deepEqual(lists.listini.map(x=>x.anno),[2027,2026,2025]);assert.equal(lists.generali.sconto_riga,10);assert.deepEqual(lists.condizioni.map(x=>x.tipo),['minima','promo_pct'])
 const publicPrices=await check<{generali:unknown;condizioni:{tipo:string}[]}>('senza cliente nessuna condizione privata',call(prices.split('&cliente=')[0]),200)
 assert.equal(publicPrices.generali,null);assert.deepEqual(publicPrices.condizioni.map(x=>x.tipo),['promo_pct'])
 await check('listini mandante estraneo negati',call(prices.replace(ma,mb)),403)
 await check('listini articolo estraneo negati',call(prices.replace(id(81),id(84))),404)
 await check('listini cliente estraneo negati',call(prices.replace(id(41),id(42))),404)
 await check('listini senza permesso catalogo negati',call(prices,'GET','reader'),403)
 await assert.rejects(withIdentity('editor',tx=>tx.query('SELECT * FROM agenzia.condizioni_riga')),e=>(e as {code:string}).code==='42501');ok('nessun accesso diretto alle condizioni')
 const activity='/api/storico-cliente?mandante='+ma+'&cliente='+id(41)+'&anno=2026'
 const onlyOrders=await check<{ordini:unknown[];fatture:unknown}>('storico cliente senza diritto fatture',call(activity),200);assert.equal(onlyOrders.ordini.length,1);assert.equal(onlyOrders.fatture,null)
 await db.query("INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,'fatture.leggi')",[a,u,ma])
 const condizioni='/api/condizioni-cliente?mandante='+ma+'&cliente='+id(41)+'&data=2026-01-01&anno=2026'
 type Cond={totale:number;cliente:{sconto_riga:number};dati:{codice:string;base:number;regole:{tipo:string;famiglia:string}[];fasce:{valore:number}[]}[]}
 await check('F6 negato senza permessi cliente e articoli',call(condizioni,'GET','reader'),403)
 await check('F6 isola il cliente',call(condizioni.replace(id(41),id(42))),404)
 await check('F6 isola la mandante',call(condizioni.replace(ma,mb)),403)
 await check('F6 rifiuta data non valida',call(condizioni.replace('01-01','02-30')),400)
 const tutti=await check<Cond>('F6 include codici fuori bozza',call(condizioni),200)
 assert.equal(tutti.cliente.sconto_riga,10);assert.equal(tutti.totale,3)
 assert.deepEqual(tutti.dati.map(r=>r.codice),['0001-A','0002-A','0003-A'])
 assert.equal(tutti.dati[1].base,6.003)
 const off=await check<Cond>('promo valide alla data iniziale',call(condizioni+'&vista=promo'),200)
 assert.equal(off.totale,2)
 assert.equal((await check<Cond>('escluse promo scadute',call(condizioni.replace('2026-01-01','2027-01-01')+'&vista=promo'),200)).totale,0)
 const page=await check<Cond>('F6 listino paginato',call(condizioni+'&vista=listino&limit=1&offset=2'),200)
 assert.equal(page.totale,3);assert.equal(page.dati[0].codice,'0003-A')
 await db.query("INSERT INTO agenzia.condizioni_riga(agenzia_id,mandante_id,cliente_id,famiglia,tipo,valore,dal,al) VALUES($1,$2,$3,'Famiglia prova 1','speciale_pct',4,'2026-01-01','2026-01-01')",[a,ma,id(41)])
 await db.query("INSERT INTO agenzia.scaglioni VALUES ($1,$2,$3,$4,1,$5)",[a,ma,id(41),id(81),JSON.stringify([{soglia:4,tipo:'extra',valore:7}])])
 const famiglie=await check<Cond>('F6 filtro famiglia e scaglioni',call(condizioni+'&q=prova%201'),200)
 assert.equal(famiglie.totale,2);assert.equal(famiglie.dati[0].fasce[0].valore,7)
 assert.ok(famiglie.dati.every(d=>d.regole.some(r=>r.famiglia==='Famiglia prova 1')))
 await db.query('DELETE FROM agenzia.scaglioni WHERE cliente_id=$1',[id(41)])
 await db.query("DELETE FROM agenzia.condizioni_riga WHERE famiglia='Famiglia prova 1'")
 const pan='/api/panoramica?mandante='+ma,stat='/api/statistiche-clienti?mandante='+ma
 await check('panoramica senza sessione negata',call(pan,'GET',''),401)
 await check('panoramica isolata per mandante',call(pan.replace(ma,mb)),403)
 await check('statistiche senza lettura clienti negate',call(stat,'GET','reader'),403)
 await check('statistiche ordinamento non valido',call(stat+'&ordine=altro'),400)
 const lettore=await check<object>('panoramica solo ordini',call(pan,'GET','reader'),200)
 assert.ok(!('fatturato' in lettore))
 await db.query(`INSERT INTO agenzia.ordini(agenzia_id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile)
 SELECT $1,$2,$3,n,d::date,s,v,x FROM (VALUES
 ('P','2023-02-28','inoltrato','EUR',100),('PO','2023-03-01','inoltrato','EUR',200),
 ('C','2024-02-29','storico_non_classificato','EUR',140),('D','2024-02-01','bozza','EUR',300),
 ('U','2024-02-01','inoltrato','USD',700),('F','2024-03-01','inoltrato','EUR',500)) t(n,d,s,v,x)`,[a,ma,id(41)])
 await db.query(`INSERT INTO agenzia.righe_ordine(agenzia_id,mandante_id,ordine_id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,netto_unitario,importo)
 SELECT agenzia_id,mandante_id,id,pos,'T','Test',q,um,30,imp/q,imp FROM agenzia.ordini CROSS JOIN
 (VALUES (1,2,'pz',20),(2,4,'pz',100),(3,1,'kg',20)) t(pos,q,um,imp) WHERE numero='C'`)
 await db.query(`INSERT INTO agenzia.documenti_fatturazione(agenzia_id,mandante_id,cliente_mandante_id,chiave_sorgente,numero,data_documento,natura,valuta,imponibile,verificato)
 SELECT $1,$2,$3,n,n,d::date,t,'EUR',x,ok FROM (VALUES
 ('AA','2023-12-31','fattura',200,true),('BB','2024-02-20','fattura',150,true),
 ('CC','2024-02-29','nota_credito',10,true),('DD','2024-02-01','nota_credito',-5,true),
 ('EE','2024-02-01','da_classificare',40,true),('FF','2024-01-01','fattura',45,false)) z(n,d,t,x,ok)`,[a,ma,id(41)])
 type Stat={totale:number;numero:number;precedente:string;ordinato:string;prima_al:string;anni:{anno:number;intero:boolean;ordinato:string;medio:string;pezzi:string|null;unitario:string;altre_um:boolean}[];dati:{prezzi:{um:string;prezzo:number}[];medio:number;ordinato:string|null;precedente:string|null}[]}
 const stats=await check<Stat>('pari periodo bisestile, note di credito, esclusioni e prezzo per UM',call(stat+'&al=2024-02-29'),200)
 assert.equal(stats.prima_al,'2023-02-28');assert.equal(stats.numero,1);assert.equal(+stats.ordinato,140);assert.equal(+stats.precedente,100)
 assert.ok(!JSON.stringify(stats).includes('fatturato'))
 const [parziale,pari,chiuso]=stats.anni
 assert.equal(parziale.anno,2024);assert.equal(Number(parziale.pezzi),6);assert.equal(+parziale.unitario,20);assert.equal(parziale.altre_um,true)
 assert.equal(+parziale.medio,140);assert.equal(+pari.ordinato,100);assert.equal(pari.pezzi,null)
 assert.equal(chiuso.intero,true);assert.equal(+chiuso.ordinato,300);assert.equal(+chiuso.medio,150)
 assert.equal(stats.dati[0].medio,140);assert.deepEqual(stats.dati[0].prezzi,[{um:'kg',prezzo:20},{um:'pz',prezzo:20}])
 assert.equal(+(await check<Stat>('valute separate',call(stat+'&al=2024-02-29&valuta=USD'),200)).ordinato,700)
 assert.equal((await check<Stat>('filtri clienti in calo',call(stat+'&al=2024-02-29&gruppo=calo'),200)).totale,0)
 const personale=stat+'&al=2024-02-29&cliente='+id(41)
 const clientePdf=await check<Stat&{mesi:{mese:number;ordinato:string;precedente:string}[]}>('Scheda statistica per singolo cliente',call(personale),200)
 assert.equal(clientePdf.totale,1);assert.equal(clientePdf.dati.length,1)
 assert.equal(clientePdf.mesi.length,1);assert.equal(clientePdf.mesi[0].mese,2)
 assert.equal(+clientePdf.mesi[0].ordinato,140);assert.equal(+clientePdf.mesi[0].precedente,100)
 assert.equal(+clientePdf.anni[0].ordinato,140)
 await db.query(`INSERT INTO agenzia.ordini(agenzia_id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile)
 SELECT $1,$2,$3,n,d::date,'inoltrato','CHF',x FROM (VALUES
 ('A1','2024-01-15',10.0049),('A2','2024-02-02',20.0049),('A3','2023-02-03',50.0001)) t(n,d,x)`,[a,ma,id(41)])
 const importi=await check<Stat&{mesi:{ordinato:string;precedente:string|null}[]}>('Scheda ed elenco conservano quattro decimali',call(personale+'&valuta=CHF'),200)
 assert.equal(importi.ordinato,'30.0098')
 assert.equal(importi.dati[0].ordinato,importi.ordinato)
 assert.equal(importi.dati[0].precedente,'50.0001')
 assert.deepEqual(importi.mesi.map(m=>[m.ordinato,m.precedente]),[['10.0049',null],['20.0049','50.0001']])
 const elencoCHF=await check<Stat>('Importi esatti anche nelle righe di elenco',call(stat+'&al=2024-02-29&valuta=CHF'),200)
 assert.equal(elencoCHF.dati[0].ordinato,importi.ordinato)
 assert.equal(elencoCHF.dati[0].precedente,importi.precedente)
 await check('Scheda di altra mandante non esposta',call(stat+'&cliente='+id(42)),404)
 await db.query("INSERT INTO agenzia.clienti_mandanti(id,agenzia_id,mandante_id,cliente_id,codice_cliente,ragione_sociale) VALUES($1,$2,$3,$4,'PROVA-SCHEDA','Cliente senza ordini')",[id(43),a,ma,id(31)])
 const senzaDati=await check<Stat>('I totali della mandante restano fuori dalla scheda di un altro cliente',call(stat+'&al=2024-02-29&cliente='+id(43)),200)
 assert.equal(senzaDati.ordinato,null);assert.equal(senzaDati.anni[0].ordinato,null)
 await db.query('DELETE FROM agenzia.clienti_mandanti WHERE id=$1',[id(43)])
 await check('Scheda PDF non accessibile senza permesso clienti',call(personale,'GET','reader'),403)
 await check('Cliente non disponibile',call(stat+'&cliente='+id(8888)),404)
 await check('Identificativo cliente non valido',call(stat+'&cliente=esempio'),400)
 await check('Scheda individuale senza altri filtri',call(personale+'&gruppo=fermi'),400)
 const parziali=await (await call(stat+'&al=2024-03-01')).json() as {dati:{incomplete:boolean;prezzi:unknown[]}[];anni:{unitario:number|null}[]}
 assert.equal(parziali.dati[0].incomplete,true);assert.deepEqual(parziali.dati[0].prezzi,[])
 assert.equal(parziali.anni[0].unitario,null);ok('dettaglio mancante sopprime entrambe le medie')
 const fermi=await(await call(stat+'&al=2025-03-01&gruppo=fermi')).json() as {dati:{ultimo:string}[]}
 assert.equal(fermi.dati[0].ultimo,'2024-03-01');ok('cliente fermo conserva ultima data')
 await db.query("DELETE FROM agenzia.righe_ordine WHERE descrizione_snapshot='Test'")
 await db.query("DELETE FROM agenzia.ordini WHERE data_ordine<'2025-01-01'")
 await db.query("DELETE FROM agenzia.documenti_fatturazione WHERE data_documento<'2025-01-01'")
 const find=async(kind:string,q:string,n:number)=>{
  const page=await check<{dati:unknown[]}>(kind+' filtro '+q,call('/api/'+kind+'?mandante='+ma+'&q='+encodeURIComponent(q)),200)
  assert.equal(page.dati.length,n)
 }
 await find('ordini','tE sin',1)
 await find('ordini','st-001',1)
 await find('ordini','002-a',1)
 await find('ordini','002-b',0)
 await find('fatture','002-a',0)
 await db.query("INSERT INTO agenzia.fatture_ordini SELECT id,$1 FROM agenzia.documenti_fatturazione WHERE mandante_id=$2",[id(51),ma])
 await find('fatture','002-a',1)
 await find('fatture','st-001',1)
 await find('fatture','sintetico',1)
 const both=await check<{ordini:unknown[];fatture:{imponibile:string;natura:string;verificato:boolean}[]}>('ordini separati da fatture verificate',call(activity),200)
 assert.equal(both.ordini.length,1);assert.equal(Number(both.fatture[0].imponibile),100);assert.equal(both.fatture[0].natura,'fattura');assert.equal(both.fatture[0].verificato,true)
 await check('storico cliente estraneo negato',call(activity.replace(id(41),id(42))),404)
 await check('storico cliente senza permesso negato',call(activity,'GET','reader'),403)
 assert.deepEqual(insertAt(['a','c'],'b',1),{rows:['a','b','c'],index:1})
 assert.deepEqual(insertAt(['a'],'b',null),{rows:['a','b'],index:1})
 assert.notEqual(fingerprint(data()),fingerprint(data('4')));ok('inserimento posizionale e invalidazione anteprima')
 const fam={[id(81)]:{detail:' 0981 '},[id(82)]:{detail:'981'},[id(83)]:{detail:'20'},[id(84)]:{detail:' '}}
 const rows=[84,81,82,85,81,83].map((n,i)=>data(String(i+1),id(n)).righe[0])
 const grouped=sortRows(rows,fam,'famiglia')
 assert.deepEqual(grouped.map(r=>r.quantita),['6','2','5','3','1','4'])
 assert.deepEqual(rows.map(r=>r.quantita),['1','2','3','4','5','6'])
 assert.equal(sortRows(grouped,fam,'famiglia'),grouped)
 assert.equal(sortRows(rows,{},'famiglia'),rows)
 ok('Shift+F2: codici con zeri distinti, ordine stabile, righe senza famiglia in coda')
 const codes={[id(81)]:{code:'A10'},[id(82)]:{code:'A2'},[id(83)]:{code:'B1'}}
 const byCode=sortRows(rows,codes,'codice')
 assert.deepEqual(byCode.map(r=>r.quantita),['3','2','5','6','1','4'])
 assert.equal(sortRows(byCode,codes,'codice'),byCode)
 const quantities=['10','2.1','','2.10','1.25','non valida'].map((qty,i)=>data(qty,id(81+i)).righe[0])
 const byQty=sortRows(quantities,{},'quantita')
 assert.deepEqual(byQty,[4,1,3,0,2,5].map(i=>quantities[i]))
 assert.equal(sortRows(byQty,{},'quantita'),byQty)
 const dec=sortRows(quantities,{},'quantita','desc')
 assert.deepEqual(dec,[0,1,3,4,2,5].map(i=>quantities[i]))
 assert.equal(sortRows(dec,{},'quantita','desc'),dec)
 assert.deepEqual(sortRows(rows,codes,'codice','desc').map(r=>r.quantita),['6','2','5','3','1','4'])
 assert.deepEqual(sortRows(rows,fam,'famiglia','desc').map(r=>r.quantita),['2','5','3','6','1','4'])
 ok('Verso decrescente stabile, gruppi e valori mancanti in coda')
 ok('Shift+F2: codici alfanumerici, quantità decimali, parità stabili e righe incomplete')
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
 await db.query("INSERT INTO agenzia.famiglie_articoli VALUES ($1,$2,'Famiglia prova 1','Legenda A'),($3,$4,'Famiglia prova 1','Legenda B')",[a,ma,b,mb])
 const lookup='/api/articoli?mandante='+ma+'&q=tEtIc'
 for(const [suffix,count] of [['',3],['&codice=002',1]] as const)assert.equal((await check<{dati:unknown[]}>('filtro '+suffix,call(lookup+suffix),200)).dati.length,count)
 const catalogo=await check<{dati:RigaStorica[]}>('legenda della sola mandante selezionata',call(lookup+'&codice=001'),200)
 assert.equal(catalogo.dati[0].descrizione_famiglia,'Legenda A')
 const endpoint=prices.replace('listini-articolo','scaglioni')
 const fasce=[{tipo:'extra',soglia:10,valore:10},{tipo:'netto',soglia:20,valore:61.5},{tipo:'sconto',soglia:30,valore:42}]
 const visuali=fasce.map(f=>({...f,soglia:String(f.soglia),valore:String(f.valore).replace('.',',')})).reverse()
 assert.deepEqual(valuta(visuali).fasce,fasce)
 assert.equal(valuta([...visuali,visuali[0]]).ok,false)
 assert.equal(valuta([{soglia:'10',valore:'100',tipo:'extra'}]).ok,false)
 assert.equal(applicata(fasce,9.999),undefined)
 for(const [q,n] of [[10,81],[19.999,81],[20,61.5],[30,58]])assert.equal(prezzo(applicata(fasce,q)!,100,10),n)
 ok('simulazione fasce e virgole, soglie incluse, limiti e duplicati')
 const put=(f=fasce,revisione=0,user='editor')=>call(endpoint,'PUT',user,{revisione,fasce:f})
 await check('fasce vietate',put(fasce,0,'limited'),403)
 await check('cliente estraneo',call(endpoint.replace(id(41),id(42))),404)
 await check('soglia ripetuta',put([fasce[0],fasce[0]]),400)
 // Condizioni attive anche quando il test viene eseguito in un altro anno.
 await db.query("INSERT INTO agenzia.listini_annuali SELECT agenzia_id,mandante_id,articolo_id,extract(year from current_timestamp at time zone 'Europe/Rome'),prezzo,um FROM agenzia.listini_annuali WHERE anno=2026 ON CONFLICT DO NOTHING")
 await db.query("UPDATE agenzia.condizioni_riga SET dal='2000-01-01',al='2100-12-31' WHERE id=$1",[id(91)])
 const fisso=(valore:number,soglia=10)=>({tipo:'netto',soglia,valore})
 const prova=[fisso(2,30),{tipo:'extra',soglia:31,valore:22}]
 assert.deepEqual([...verificaFasce(prova,1.45,50,[],'2026-12-27').keys()],[30])
 assert.equal(prezzo(prova[1],1.45,50),0.566)
 await check('prezzo superiore al netto base',put([fisso(95),fisso(60,20)]),400)
 await check('netto uguale alla base',put([fisso(90),fisso(60,20)]),400)
 await check('sconto peggiore del generale',put([{tipo:'sconto',soglia:10,valore:5}]),400)
 await check('prezzo crescente con la quantità',put([fisso(60),fisso(65,20)]),400)
 await check('promo più conveniente dentro la fascia',put([fasce[0]]),400)
 await check('nuove fasce',put(),200)
 const spostate=[{...fasce[0],soglia:16},...fasce.slice(1)]
 assert.ok(verificaFasce(spostate,100,10,[],'2026-12-27',fasce).has(16))
 await check('rimozione prima soglia',put(fasce.slice(1),1),400)
 await check('slittamento soglia',put(spostate,1),400)
 await check('rimozione ultima soglia',put(fasce.slice(0,2),1),400)
 await check('aumento rispetto al prezzo salvato',put([fisso(85),...fasce.slice(1)],1),400)
 await check('conflitto aggiornamento',put(),409)
 for(const [qty,netto] of [['9',90],['10',81],['19',81],['20',61.5],['30',58],['10',81]] as const)assert.equal((await check<CalcoloBozza>('soglia '+qty,calc(data(qty)),200)).righe[0].netto,netto)
 assert.equal((await check<CalcoloBozza>('manuale su fascia',calc({...data(),righe:[{...data().righe[0],sconto_manuale:'55'}]}),200)).righe[0].netto,45)
 assert.equal((await check<CalcoloBozza>('altro articolo',calc(data('20',id(83))),200)).righe[0].netto,19)
 await db.query('UPDATE agenzia.scaglioni SET fasce=$1 WHERE cliente_id=$2 AND articolo_id=$3',[JSON.stringify([fisso(200),fisso(80,20),fisso(50,31)]),id(41),id(81)])
 for(const [q,n] of [['10',90],['20',75],['31',50]] as const)assert.equal((await check<CalcoloBozza>('fasce pregresse, miglior prezzo a '+q,calc(data(q)),200)).righe[0].netto,n)
 await check('ripristino',put([],1),200)
 await db.query("UPDATE agenzia.condizioni_riga SET dal='2026-01-01',al='2026-12-31' WHERE id=$1",[id(91)])
 const historical=(await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows
 const body={id:id(101),revisione:0,dati:data(),versione_calcolo:p.versione_calcolo}
 const save=(d:unknown,user='editor')=>call(url(),'POST',user,d)
 await check('lettore non salva',save(body,'reader'),403)
 const saved=await check<BozzaSalvata>('salvataggio sintetico',save(body),201)
 assert.equal(saved.revisione,1);assert.deepEqual(saved.dati,data())
 {
  await db.exec(`CREATE SCHEMA neon_auth;
   CREATE TABLE neon_auth."user"(id text PRIMARY KEY,email text,"emailVerified" boolean,banned boolean);
   INSERT INTO neon_auth."user" VALUES ('editor','editor@example.org',true,false),('limited','limited@example.org',true,false),
   ('other','other@example.org',true,false),('reader','reader@example.org',true,false)`)
  const path='/api/promemoria?mandante='+ma+'&tipo='
  const ordine=path+'ordine&id='+id(51),art=path+'articolo&id='+id(81),draft=path+'bozza&id='+saved.id+'&revisione=1'
  const rid=(await db.query<{id:string}>('select id from agenzia.righe_ordine where ordine_id=$1 and posizione=1',[id(51)])).rows[0].id
  const riga=path+'riga&id='+rid+'&ordine='+id(51)
  type Preview=import('./src/lib/promemoria').AnteprimaPromemoria
  await check('promemoria anonimo',call(art,'GET',''),401)
  await check('promemoria senza permessi cliente',call(ordine,'GET','reader'),403)
  await check('promemoria altra agenzia',call(ordine,'GET','other'),403)
  await check('riga di altro ordine',call(riga.replace(id(51),id(52))),409)
  await check('articolo altra mandante',call(path+'articolo&id='+id(84)),409)
  await check('revisione cambiata',call(draft+'0'),409)
  await check('riga bozza inesistente',call(draft+'&posizione=12'),409)
  const av=await check<Preview>('articolo senza cliente',call(art),200)
  assert.equal(av.cliente,'');assert.equal(av.modalita,'simulata')
  assert.deepEqual(av.destinatari.map(d=>d.id),[u,limited]);assert.ok(!JSON.stringify(av).includes('@'))
  const ac=await check<Preview>('articolo con cliente',call(art+'&clienteId='+id(41)),200)
  const ov=await check<Preview>('ordine con cliente',call(ordine),200)
  assert.ok(ov.cliente);assert.equal(ac.cliente,ov.cliente)
  const bv=await check<Preview>('bozza con cliente e rev.',call(draft+'&posizione=1'),200)
  assert.equal(bv.cliente,saved.calcolo.cliente.nome);assert.match(bv.riferimenti.join(' '),/rev. 1.*Riga 1/)
  const rv=await check<Preview>('singola riga originale',call(riga),200)
  assert.equal(rv.cliente,ov.cliente);assert.match(rv.riferimenti.join(' '),/TEST-001.*Riga 1.*0001-A.*2 pz/)
  const dati={id:id(890),versione:av.versione,cliente:'Cliente manuale',note:'Verificare consegna',destinatario:limited,modalita:'simulata',confermato:true}
  for(const datiErrati of [{note:' '},{cliente:''},{confermato:false},{destinatario:'outside@example.org'},{riferimenti:['testo falso']}]){
   await check('dati promemoria non validi',call(art,'POST','editor',{...dati,...datiErrati}),400)
  }
  await check('utente esterno escluso',call(art,'POST','editor',{...dati,destinatario:other}),403)
  await check('fonte cambiata',call(ordine,'POST','editor',dati),409)
  await check('cambio modalità',call(art,'POST','editor',{...dati,modalita:'reale'}),409)
  await db.exec(`UPDATE neon_auth."user" SET "emailVerified"=false WHERE id='limited'`)
  await check('email non più verificata',call(art,'POST','editor',dati),403)
  await db.exec(`UPDATE neon_auth."user" SET "emailVerified"=true WHERE id='limited'`)
  const sim=await check<{stato:string}>('simulazione con nome libero',call(art,'POST','editor',dati),201)
  assert.equal(sim.stato,'simulata')
  await check('nessun doppio invio',call(art,'POST','editor',dati),409)
  assert.equal((await withIdentity('limited',tx=>tx.query('select * from agenzia.promemoria'))).rows.length,1)
  const messages:{to:string;text:string;subject:string}[]=[]
  const reale=createApi(withIdentity,async()=> 'editor',{agency:a,mandante:ma,from:'test@example.org',async send(_,msg){
   messages.push(msg)
   if(messages.length===2)throw Error('timeout')
   return {stato:'accettata',ricevuta:'ok'}
  }})
  const run=(n:number)=>reale(new Request('https://test.invalid'+riga,{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({...dati,id:id(n),cliente:'Nome corretto',versione:rv.versione,modalita:'reale'})}))
  assert.equal((await check<{stato:string}>('consegna con trasporto fittizio',run(891),201)).stato,'accettata')
  assert.equal(messages[0].to,'limited@example.org');assert.match(messages[0].text,/Nome corretto[\s\S]*TEST-001[\s\S]*0001-A[\s\S]*Verificare consegna/)
  await check('invio ripetuto escluso',run(891),409)
  assert.equal((await check<{stato:string}>('esito incerto',run(892),201)).stato,'incerto')
  assert.equal(messages.length,2)
  assert.deepEqual((await db.query<{stato:string}>('select stato from agenzia.promemoria order by id')).rows.map(r=>r.stato),['simulata','accettata','incerto'])
  const inbox='/api/miei-promemoria'
  type Elenco=import('./src/lib/promemoria').ElencoPromemoria
  const elenco=(user:string,f='')=>check<Elenco>('elenco personale '+user+f,call(inbox+f,'GET',user),200)
  await check('area riservata',call(inbox,'GET',''),401)
  await check('nessun filtro per utente arbitrario',call(inbox+'?utente='+u),400)
  assert.equal((await elenco('editor')).tutti,0)
  assert.equal((await elenco('editor','?vista=inviati')).aperti,3)
  assert.equal((await elenco('other')).tutti,0)
  assert.equal((await elenco('limited','?mandante='+mb)).tutti,0)
  assert.equal((await elenco('limited','?q=TEST-001')).tutti,2)
  const voce=(await elenco('limited','?q=manuale')).dati[0]
  assert.equal(voce.dettagli?.mittente,'Editor');assert.equal(voce.dettagli?.note,dati.note)
  assert.equal(voce.dettagli?.destinatario,'Limited');assert.equal(voce.stato,'simulata')
  const chiudi=(user:string,revisione=1,completato=true)=>call(inbox,'PUT',user,{id:voce.id,revisione,completato})
  await check('mittente non chiude per il destinatario',chiudi('editor'),409)
  await check('altra agenzia non chiude',chiudi('other'),409)
  await check('destinatario completa',chiudi('limited'),200)
  await check('controllo revisione promemoria',chiudi('limited'),409)
  assert.equal((await elenco('limited')).aperti,2)
  assert.equal((await elenco('editor','?vista=inviati&stato=completati')).dati[0].id,voce.id)
  await check('destinatario riapre',chiudi('limited',2,false),200)
  await db.query("DELETE FROM agenzia.abilitazioni WHERE utente_id=$1 AND mandante_id=$2 AND privilegio='articoli.leggi'",[limited,ma])
  assert.equal((await elenco('limited')).tutti,2)
  await check('revoca impedisce la chiusura',chiudi('limited',3),409)
  await db.query("INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,'articoli.leggi')",[a,limited,ma])
  await check('promemoria a se stessi',call(art,'POST','editor',{...dati,destinatario:u,id:id(893)}),201)
  const self=(await elenco('editor')).dati[0]
  assert.ok(self.mio&&self.autore)
  assert.equal((await elenco('editor','?vista=inviati')).tutti,4)
  assert.equal((await withIdentity('limited',tx=>tx.query('select * from agenzia.promemoria'))).rows.length,3)
  type U=import('./src/lib/utenti').Utente
  const utenti='/api/utenti',login='/api/accesso'
  const auth=(nome:string)=>call(login,'POST',nome)
  const az=(user:string)=>call(inbox+'?vista=agenzia&stato=tutti','GET',user)
  const lista=async(user='editor')=>(await check<{dati:U[]}>('gestione abilitata',call(utenti,'GET',user),200)).dati
  const profilo={nome:'Segreteria',profilo:'backoffice',attivo:true,accessi:{[ma]:['ordini.leggi','articoli.leggi','clienti.leggi','ordini.bozze']}}
  const nuova={...profilo,email:'segreteria@example.org'}
  const aggiungi=(d:unknown,user='editor')=>call(utenti,'POST',user,d)
  const cambia=(d:unknown,user='editor')=>call(utenti,'PUT',user,d)
  assert.equal((await check<{profilo:string}>('profilo attivo',auth('editor'),200)).profilo,'agente_admin')
  await check('accesso non censito',auth('secretary'),401)
  await check('non admin non elenca utenti',call(utenti,'GET','limited'),403)
  await check('non admin non crea utenti',aggiungi(nuova,'limited'),403)
  await check('non admin non consulta agenzia',az('limited'),403)
  assert.equal((await check<Elenco>('agente amministratore consulta agenzia',az('editor'),200)).tutti,4)
  assert.equal((await lista()).length,3)
  await check('non posso modificarmi',cambia({...profilo,id:u,versione:1}),403)
  await check('modifica di altra agenzia',cambia({...profilo,id:other,versione:1}),403)
  await check('email duplicata',aggiungi({...nuova,email:'EDITOR@example.org'}),409)
  await check('mandante estranea',aggiungi({...nuova,accessi:{[mb]:['ordini.leggi']}}),403)
  await check('dipendenze obbligatorie',aggiungi({...nuova,accessi:{[ma]:['ordini.bozze']}}),400)
  await check('profilo sconosciuto',aggiungi({...nuova,profilo:'root'}),400)
  const target=(await check<{id:string}>('nuovo utente in attesa',aggiungi(nuova),201)).id
  assert.ok((await lista()).find(x=>x.id===target)?.attesa)
  await check('profilo in attesa già registrato',aggiungi(nuova),409)
  await db.exec(`INSERT INTO neon_auth."user" VALUES ('secretary','Segreteria@example.org',false,false)`)
  await check('email non verificata esclusa',auth('secretary'),401)
  await db.exec(`UPDATE neon_auth."user" SET "emailVerified"=true WHERE id='secretary'`)
  assert.equal((await check<{profilo:string}>('primo accesso collegato',auth('secretary'),200)).profilo,'backoffice')
  await check('backoffice non amministra',az('secretary'),403)
  assert.equal((await elenco('secretary')).tutti,0)
  assert.equal((await withIdentity('secretary',tx=>tx.query('select * from agenzia.promemoria'))).rows.length,0)
  const edit={...profilo,id:target,versione:2,profilo:'backoffice_admin'}
  await check('protezione versione precedente',cambia({...edit,versione:1}),409)
  await check('abilita amministratore backoffice',cambia(edit),200)
  assert.equal((await check<Elenco>('backoffice amministratore legge agenzia',az('secretary'),200)).tutti,4)
  assert.equal((await lista('secretary')).find(x=>x.io)?.profilo,'backoffice_admin')
  await check('permesso non posseduto',aggiungi({...nuova,email:'nuova@example.org',accessi:{[ma]:['fatture.leggi']}},'secretary'),403)
  await check('admin non completa per un collega',chiudi('secretary',3),409)
  await check('non amplia privilegi di altri amministratori',cambia({...edit,id:u,versione:1},'secretary'),403)
  await check('riduce diritti sulle mandanti',cambia({...edit,versione:3,accessi:{[ma]:['clienti.leggi','ordini.leggi']}}),200)
  assert.equal((await check<Elenco>('vista amministrativa limitata alle autorizzazioni',az('secretary'),200)).tutti,2)
  await check('revoca amministrazione',cambia({...edit,versione:4,profilo:'agente'}),200)
  await check('vista amministrativa revocata senza nuovo login',az('secretary'),403)
  await check('disattiva profilo',cambia({...edit,versione:5,attivo:false}),200)
  await check('account disattivato non entra',auth('secretary'),401)
  await db.exec(`INSERT INTO neon_auth."user" VALUES ('existing','existing@example.org',true,false)`)
  await check('abilita account già verificato',aggiungi({...nuova,email:'existing@example.org'}),201)
  await check('accesso account collegato',auth('existing'),200)
 }
 const pdf=pdfBozza(saved,'Mandante sintetico A')
 assert.equal(pdf.getNumberOfPages(),1);assert.ok(pdf.output().includes('BOZZA DI COLLAUDO'));ok('PDF usa snapshot persistito e watermark')
 const longData={...saved,dati:{...saved.dati,note:'Nota sintetica '.repeat(130)},calcolo:{...saved.calcolo,righe:Array.from({length:40},(_,i)=>({...saved.calcolo.righe[0],codice:'TEST-'+(i+1),descrizione:'Descrizione estesa della riga con dettagli commerciali '.repeat(3)}))}}
 const longPdf=pdfBozza(longData,'Mandante sintetico A');assert.ok(longPdf.getNumberOfPages()>1);ok('PDF multipagina')
 if(process.env.AGENZIAPRO_PDF_TEST){const out='.tmp/pdf-connected';mkdirSync(out,{recursive:true});writeFileSync(out+'/singolo.pdf',Buffer.from(pdf.output('arraybuffer')));writeFileSync(out+'/multipagina.pdf',Buffer.from(longPdf.output('arraybuffer')))}
 const mail='/api/email?mandante='+ma
 const posta={id:id(301),cliente:id(41),ordine:{id:saved.id,revisione:1},destinatario:'demo@example.org',oggetto:'Riepilogo ordine raccolto',testo:'Esempio',allegati:[],confermato:true,modalita:'simulata'}
 await check('anonimo non legge registro',call(mail,'GET',''),401)
 await check('altro mandante escluso',call(mail.replace(ma,mb)),403)
 await check('invio non confermato',call(mail,'POST','editor',{...posta,confermato:false}),400)
 await check('cliente estraneo',call(mail,'POST','editor',{...posta,cliente:id(42)}),404)
 await check('forzatura reale bloccata',call(mail,'POST','editor',{...posta,modalita:'reale'}),409)
 const copiaCliente=pdfBozza(saved,'Mandante A',true).output()
 assert.ok(copiaCliente.includes('RIEPILOGO ORDINE RACCOLTO')&&!copiaCliente.includes('CONFERMA ORDINE'))
 await check('vecchia conferma rifiutata',call(mail,'POST','editor',{...posta,oggetto:'Conferma ordine'}),409)
 await check('simula riepilogo',call(mail,'POST','editor',posta),201)
 await check('doppio invio bloccato',call(mail,'POST','editor',posta),409)
 await check('stessa revisione con UUID diverso bloccata',call(mail,'POST','editor',{...posta,id:id(399)}),409)
 const doc={...posta,id:id(302),ordine:null,allegati:[{filename:'brochure.pdf',content:Buffer.from(pdf.output('arraybuffer')).toString('base64')}]}
 const repo='/api/repository?mandante='+ma
 const file=doc.allegati[0]
 const archive=(mandanti=[ma],user='editor',filename=file.filename)=>call(repo,'POST',user,{documenti:[{file:{...file,filename},mandanti}]})
 await check('file non valido',call(repo,'POST','editor',{documenti:[{file:{...file,filename:'finto.xls'},mandanti:[ma]}]}),400)
 await check('cartella non autorizzata',archive([ma,mb]),403)
 await check('archiviazione in sola lettura vietata',archive([ma],'limited'),403)
 await check('archiviazione documento',archive(),201)
 assert.equal((await check<{aggiunte:number}>('stesso contenuto rinominato',archive([ma],'editor','altra.pdf'),200)).aggiunte,0)
 const cartella=await check<{dati:{id:string;impronta:string}[]}>('cartella e ricerca nome',call(repo+'&q=chur'),200)
 assert.equal(cartella.dati.length,1)
 const fileId=cartella.dati[0].id, impronte=[cartella.dati[0].impronta]
 assert.deepEqual((await check<{presenti:string[]}>('verifica duplicato',call(repo,'POST','editor',{impronte}),200)).presenti,impronte)
 await check('file non divulgato',call(repo.replace(ma,mb)+'&id='+fileId,'GET','other'),404)
 assert.deepEqual(await check('riuso allegato',call(repo+'&id='+fileId),200),file)
 const mc=id(128)
 await db.query("INSERT INTO agenzia.mandanti VALUES ($1,$2,'SINT-C','Terza ditta')",[mc,a])
 await db.query("INSERT INTO agenzia.abilitazioni VALUES ($1,$2,$3,'clienti.leggi'),($1,$2,$3,'clienti.scrivi')",[a,u,mc])
 await check('condivisione in due cartelle',archive([ma,mc]),201)
 assert.deepEqual(await check('allegato seconda cartella',call(repo.replace(ma,mc)+'&id='+fileId),200),file)
 assert.equal((await db.query<{n:number}>('SELECT count(*)::int n FROM agenzia.documenti_interni')).rows[0].n,1)
 await check('documentazione senza permesso',call(mail,'POST','limited',doc),403)
 await check('allegato non valido',call(mail,'POST','editor',{...doc,allegati:[{filename:'falso.xlsx',content:'YWFhYWFhYWFhYQ=='}]}),400)
 await check('documentazione PDF',call(mail,'POST','editor',doc),201)
 const registro=await check<{dati:{stato:string;allegati:{nome:string}[]}[]}>('registro cliente',call(mail+'&cliente='+id(41)),200)
 assert.equal(registro.dati.length,2);assert.ok(registro.dati.every(d=>d.stato==='simulata'));assert.ok(registro.dati.some(d=>d.allegati[0].nome.startsWith('Riepilogo-B-')))
 assert.equal((await check<{dati:unknown[]}>('registro separato',call(mail+'&cliente='+id(42)),200)).dati.length,0)
 let nSent=0
 const mock=createApi(withIdentity,async()=> 'editor',{agency:a,mandante:ma,from:'test@example.org',async send(key,message){assert.equal(message.to,posta.destinatario);assert.equal(message.attachments.length,1);nSent++;if(key===id(304))throw Error();return {stato:'accettata',ricevuta:'test'}}})
 const transport=(n:number,reinvioDi?:string)=>mock(new Request('https://test.invalid'+mail,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...doc,id:id(n),reinvioDi,modalita:'reale'})}))
 assert.equal((await check<{stato:string}>('provider fittizio',transport(303),201)).stato,'accettata')
 await check('nessun secondo invio al provider',transport(303),409)
 assert.equal((await check<{stato:string}>('timeout dopo reinvio esplicito',transport(304,id(303)),201)).stato,'incerto');assert.equal(nSent,2)
 await check('identico contenuto bloccato dopo timeout',transport(306),409)
 await check('consenso superato bloccato',transport(306,id(303)),409)
 assert.equal(nSent,2)
 const retry=await check<BozzaSalvata>('retry idempotente',save(body),201)
 assert.equal(retry.numero,saved.numero)
 const open=await check<BozzaSalvata>('lettura bozza persistita',call(url('/'+saved.id)),200)
 assert.deepEqual(open.famiglie?.[id(81)],{detail:'Famiglia prova 1',descrizioneFamiglia:'Legenda A'})
 assert.deepEqual(open.dati,data());assert.equal(open.calcolo.imponibile,1470)
 await check('lettore puo consultare',call(url('/'+saved.id),'GET','reader'),200)
 await check('altra agenzia non vede la bozza',call(url('/'+saved.id,mb),'GET','other'),404)
 const fragment=saved.calcolo.cliente.nome.slice(1,-1).toUpperCase()
 assert.ok(fragment.length>0)
 const found=await check<{dati:{id:string}[]}>('bozze: frammento interno del cliente',call(url()+'&q='+encodeURIComponent(fragment)),200)
 assert.equal(found.dati[0].id,saved.id)
 const missing=await check<{dati:unknown[]}>('bozze: nessuna corrispondenza',call(url()+'&q=assente-xyz-999999'),200)
 assert.equal(missing.dati.length,0)
 const list=await check<{dati:unknown[]}>('lista isolata',call(url()),200);assert.equal(list.dati.length,1)
 const second={...body,revisione:1,dati:data('4'),versione_calcolo:below.versione_calcolo}
 await check('nuova revisione',save(second),200)
 await check('conflitto revisione obsoleta',save({...body,revisione:1}),409)
 await check('conferma obsoleta',call(mail,'POST','editor',{...posta,id:id(305)}),409)
 const revisions=(await db.query<{revisione:number;calcolo:CalcoloBozza}>('SELECT revisione,calcolo FROM agenzia.revisioni_bozza ORDER BY revisione')).rows
 assert.deepEqual(revisions.map(x=>[x.revisione,x.calcolo.imponibile]),[[1,1470],[2,352.8]]);ok('snapshot delle revisioni conservati')
 await db.query('UPDATE agenzia.listini_annuali SET prezzo=110 WHERE articolo_id=$1 AND anno=2026',[id(81)])
 await check('prezzo cambiato dal momento del calcolo',save({...second,revisione:2}),409)
 await assert.rejects(withIdentity('editor',tx=>tx.query('UPDATE agenzia.bozze_ordini SET revisione=9'),true),e=>(e as {code:string}).code==='42501');ok('scrittura diretta bloccata')
 assert.deepEqual((await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows,historical);ok('storico immutato')
 assert.equal((await db.query<{n:number}>("SELECT count(*)::int AS n FROM agenzia.audit WHERE azione LIKE 'bozza.%'")).rows[0].n,2);ok('audit solo per salvataggi riusciti')
 const righe=await check<{dati:RigaStorica[]}>('collegamento articoli per modifica',call('/api/ordini/'+id(51)+'/righe'),200)
 assert.equal(righe.dati[0].articolo_id,id(81))
 assert.equal(righe.dati[0].famiglia,'Famiglia prova 1')
 assert.equal(righe.dati[0].descrizione_famiglia,'Legenda A');ok('famiglia presente in ordine e bozza riaperta')
 const ordine=await check<CalcoloBozza>('ricalcolo modifica',calc(data()),200)
 await check('cliente originale protetto',save({...body,id:id(51),dati:{...data(),cliente_id:id(42)}}),400)
 await check('modifica collegata',save({...body,id:id(51),versione_calcolo:ordine.versione_calcolo}),201)
 const edit=await check<BozzaSalvata>('riapertura ordine in modifica',call(url('/'+id(51))),200)
 assert.equal(edit.ordine_originale,'TEST-001')
 const arch=await check<{dati:{bozza_rev:number}[]}>('revisione visibile in archivio',call('/api/ordini?mandante='+ma+'&q=TEST-001'),200)
 assert.equal(arch.dati[0].bozza_rev,1)
 assert.deepEqual((await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows,historical)
 // Al riordino l'ordine originale può già avere una propria modifica collegata.
 const originali=righe.dati
 const ref={numero:'TEST-001',valuta:'EUR',cliente_mandante_id:id(41),data_ordine:'2024-01-03'}
 const copia=daArchivio(ref,originali,true)
 assert.equal(copia.data_ordine,nuovaBozza().data_ordine)
 assert.equal(copia.anno_listino,nuovaBozza().anno_listino)
 assert.equal(copia.righe[0].sconto_manuale,null)
 assert.equal(copia.riferimento,'Riordino da TEST-001')
 assert.equal(daArchivio(ref,originali,false).data_ordine,ref.data_ordine)
 assert.throws(()=>daArchivio(ref,[{...originali[0],articolo_id:null}],true),/Nessuna riga/)
 assert.throws(()=>daArchivio(ref,[{...originali[0],quantita:'0.0005'}],true))
 assert.throws(()=>daArchivio({...ref,valuta:'USD'},originali,true))
 assert.throws(()=>daArchivio(ref,Array(MAX_RIGHE_BOZZA+1).fill(originali[0]),true),/Nessuna riga/)
 assert.equal(variazione({um:'pz',netto:75},{...originali[0],valuta:'EUR'}),'+25,00%')
 for(const x of [{um:'kg'},{valuta:'GBP'},{netto_unitario:'0'}])
   assert.equal(variazione({um:'pz',netto:75},{...originali[0],valuta:'EUR',...x}),'—')
 ok('riordino con data di oggi, controlli integrità e variazioni omogenee')
 {
   const recente={valuta:'EUR',um:'EA',netto_unitario:'82.9755'}
   const iniziale={valuta:'EUR',um:'EA',netto_unitario:'70.39305'}
   const storico=[recente,iniziale]
   assert.deepEqual(storico.map((r,i)=>variazioneVendita(r,storico[i+1])),['+17,87%','—'])
   assert.equal(variazione({um:'EA',netto:82.976},iniziale),'+17,88%')
   assert.equal(variazioneVendita(iniziale,recente),'-15,16%')
   assert.equal(variazioneVendita(recente,recente),'0,00%')
   for(const x of [{um:'kg'},{valuta:'USD'},{netto_unitario:'0'},{netto_unitario:'NaN'}])
     assert.equal(variazioneVendita(recente,{...iniziale,...x}),'—')
   assert.equal(variazioneVendita({...recente,netto_unitario:''},iniziale),'—')
   ok('storico vendite: variazione sul netto precedente senza arrotondare i prezzi e senza usare la bozza')
 }
 const estesa=(n:number)=>({...copia,data_ordine:'2026-12-17',anno_listino:2026,righe:Array.from({length:n},()=>copia.righe[0])})
 await check('501 righe rifiutate senza tagli',calc(estesa(MAX_RIGHE_BOZZA+1)),400)
 const max=await check<CalcoloBozza>('500 righe ammesse',calc(estesa(500)),200)
 assert.equal(max.righe.length,500)
 const lunga=estesa(428)
 const corrente=await check<CalcoloBozza>('428 righe ricalcolate con listino corrente',calc(lunga),200)
 assert.equal(corrente.righe.length,428)
 assert.notEqual(corrente.righe[0].netto,Number(originali[0].netto_unitario))
 const indipendente={id:id(705),revisione:0,dati:lunga,versione_calcolo:corrente.versione_calcolo}
 await check('salvataggio indipendente della bozza di 428 righe',save(indipendente),201)
 const lettura=await check<BozzaSalvata>('riapertura integrale bozza da storico',call(url('/'+id(705))),200)
 assert.deepEqual(lettura.dati,lunga)
 assert.equal(lettura.ordine_originale,null)
 assert.equal(lettura.calcolo.righe.length,428)
 assert.equal((await (await call(url('/'+id(51)))).json() as BozzaSalvata).revisione,1)
 assert.deepEqual((await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows,historical)
 assert.deepEqual((await (await call('/api/ordini/'+id(51)+'/righe')).json() as {dati:RigaStorica[]}).dati,originali)
 ok('riordino lascia intatte testata, righe e bozza collegata')
 const mixed={...data(),righe:[data('1',id(83)).righe[0],manual.righe[0],data('2',id(83)).righe[0],data().righe[0]]}
 const before=await check<CalcoloBozza>('calcolo prima del raggruppamento',calc(mixed),200)
 const mixedId=id(706)
 await check('salvataggio con famiglie alternate',save({id:mixedId,revisione:0,dati:mixed,versione_calcolo:before.versione_calcolo}),201)
 const draft=await check<BozzaSalvata>('riapertura con famiglie da catalogo',call(url('/'+mixedId)),200)
 const sorted={...draft.dati,righe:sortRows(draft.dati.righe,draft.famiglie??{},'famiglia')}
 assert.deepEqual(sorted.righe,[1,3,0,2].map(i=>mixed.righe[i]))
 const after=await check<CalcoloBozza>('ricalcolo per famiglia',calc(sorted),200)
 assert.equal(after.imponibile,before.imponibile)
 assert.deepEqual(after.righe,[1,3,0,2].map(i=>before.righe[i]))
 await check('salvataggio ordine per famiglia',save({id:mixedId,revisione:draft.revisione,dati:sorted,versione_calcolo:after.versione_calcolo}),200)
 const reopened=await check<BozzaSalvata>('riapertura dopo Shift+F2 e salvataggio',call(url('/'+mixedId)),200)
 assert.deepEqual(reopened.dati,sorted)
 assert.equal(sortRows(reopened.dati.righe,reopened.famiglie??{},'famiglia'),reopened.dati.righe)
 ok('righe ripetute, quantità, sconto manuale, prezzi e imponibile conservati')
 const ditte='/api/mandanti'
 const listaDitte=async (user:string)=>((await (await call(ditte+'?bozze=1','GET',user)).json()) as {dati:Mandante[]}).dati
 const iniziali=await listaDitte('editor')
 assert.equal(iniziali.find(m=>m.id===ma)?.gestisci,true)
 assert.equal(iniziali.find(m=>m.id===mc)?.gestisci,false)
 assert.equal(iniziali.find(m=>m.id===ma)?.attiva,true)
 assert.equal((await listaDitte('reader'))[0].gestisci,false);ok('permessi ditte distinti per mandante')
 const datiM={...nuovaDitta(),nome:'Ditta esempio',email_ordini:'ordini@example.org',partita_iva:'01234567890',indirizzo:'Via Test 1',note:'Riservato'}
 const creaDitta=(dati:unknown,user='editor')=>call(ditte,'POST',user,{dati,revisione:null})
 const aggiornaDitta=(d:SchedaDitta,user='editor')=>call(ditte+'/'+d.id,'PUT',user,{dati:d.dati,revisione:d.revisione})
 const esistente=await check<SchedaDitta>('scheda preesistente',call(ditte+'/'+ma),200)
 assert.equal(esistente.dati.codice,'TEST-A')
 await check('nessuna creazione anonima',creaDitta(datiM,''),401)
 await check('lettore non crea ditte',creaDitta(datiM,'reader'),403)
 await check('operatore senza gestione non crea',creaDitta(datiM,'limited'),403)
 await check('scheda riservata ai gestori',call(ditte+'/'+ma,'GET','reader'),404)
 await check('scheda altra agenzia non visibile',call(ditte+'/'+mb),404)
 await check('ragione sociale obbligatoria',creaDitta({...datiM,nome:' '}),400)
 await check('IVA obbligatoria',creaDitta({...datiM,partita_iva:''}),400)
 await check('email ordini obbligatoria',creaDitta({...datiM,email_ordini:''}),400)
 await check('PEC non valida',creaDitta({...datiM,pec:'pec'}),400)
 await check('agenzia non impostabile dal client',creaDitta({...datiM,agenzia_id:b}),400)
 const nuova=await check<{id:string;ditte:Mandante[]}>('salva nuova mandante e aggiorna selettore',creaDitta(datiM),201)
 const m=nuova.ditte.find(x=>x.id===nuova.id)!
 assert(m.gestisci&&m.bozze&&m.clienti&&m.articoli&&m.scrivi_clienti&&m.ordini&&m.fatture)
 assert.equal(m.codice,'M0001')
 assert(!(await listaDitte('reader')).some(x=>x.id===m.id))
 assert(!(await listaDitte('other')).some(x=>x.id===m.id))
 assert(!JSON.stringify(nuova.ditte).includes('Riservato'));ok('solo creatore abilitato, note non esposte nel selettore')
 const empty=await check<{dati:unknown[]}>('archivio nuovo e vuoto',call('/api/clienti?mandante='+m.id),200)
 assert.deepEqual(empty.dati,[])
 const ripresa=await check<SchedaDitta>('recupero dati ditta',call(ditte+'/'+m.id),200)
 assert.deepEqual(ripresa.dati,{...datiM,codice:m.codice})
 await check('nessuna modifica tra agenzie',aggiornaDitta({...ripresa,id:mb}),403)
 await check('nessuna modifica su altra ditta priva dei diritti',aggiornaDitta({...ripresa,id:mc}),403)
 await check('codice esistente protetto',aggiornaDitta({...ripresa,dati:{...ripresa.dati,codice:'Z'}}),400)
 await check('blocca IVA duplicata',creaDitta({...datiM,nome:'Beta'}),409)
 await check('blocca nome duplicato',creaDitta({...datiM,nome:'ditta   ESEMPIO',partita_iva:'11234567890'}),409)
 await check('blocca sigla duplicata',creaDitta({...datiM,codice:'test-a',nome:'Beta',partita_iva:'11234567890'}),409)
 const nuova2=await check<{id:string;ditte:Mandante[]}>('sigla manuale',creaDitta({...datiM,codice:'de-2',nome:'Beta',partita_iva:'11234567890'}),201)
 assert.equal(nuova2.ditte.find(x=>x.id===nuova2.id)?.codice,'DE-2')
 const aggiornata={...esistente,dati:{...datiM,codice:'TEST-A',nome:'Alfa',attiva:false,partita_iva:'31234567890'}}
 await check('rinomina e sospensione',aggiornaDitta(aggiornata),200)
 await check('conflitto versione obsoleta',aggiornaDitta(aggiornata),409)
 const sospesa=(await listaDitte('editor')).find(x=>x.id===ma)!
 assert.equal(sospesa.nome,'Alfa');assert.equal(sospesa.bozze,false);assert.equal(sospesa.attiva,false)
 await check('no nuove bozze su sospesa',calc(data()),403)
 await check('storico ancora leggibile',call('/api/ordini?mandante='+ma),200)
 await check('riattivazione',aggiornaDitta({...aggiornata,revisione:2,dati:{...aggiornata.dati,attiva:true}}),200)
 await check('nuove bozze riammesse',calc(data()),200)
 await assert.rejects(withIdentity('editor',tx=>tx.query("UPDATE agenzia.mandanti SET nome='X'"),true),e=>(e as {code:string}).code==='42501')
 assert.equal((await db.query<{n:number}>("SELECT count(*)::int AS n FROM agenzia.audit WHERE azione LIKE 'mandante.%'")).rows[0].n,4);ok('audit ditte e scrittura diretta bloccata')
 await db.query("DELETE FROM agenzia.abilitazioni WHERE utente_id=$1 AND mandante_id=$2 AND privilegio='ordini.sconto_manuale'",[u,ma])
 await check('revoca disabilita modifica anche con scheda aperta',aggiornaDitta({...aggiornata,revisione:3}),403)
 assert.deepEqual((await db.query('SELECT * FROM agenzia.ordini ORDER BY id')).rows,historical)
 // Dati relativi alla data italiana del server, indipendenti dalla data delle fixture.
 await db.query("INSERT INTO agenzia.articoli(id,agenzia_id,mandante_id,codice,descrizione) VALUES ($1,$2,$3,'PROVA-24-A','Test storico')",[id(993),a,ma])
 const vendite=hist.replace(id(81),id(993))+'&periodo=24m'
 type PaginaVendite={dal:string;al:string;altre:boolean;dati:{numero:string;data_ordine:string;netto_unitario:string}[]}
 await check('storico rapido riservato',call(vendite,'GET',''),401)
 await check('storico rapido richiede il catalogo',call(vendite,'GET','reader'),403)
 await check('storico rapido di altra mandante negato',call(vendite.replace(ma,mb)),403)
 for(const filtro of ['&ambito=mandante','&confronto=famiglia'])await check('storico rapido non estendibile '+filtro,call(vendite+filtro),400)
 await check('periodo non valido',call(hist+'&periodo=12m'),400)
 await db.query("INSERT INTO agenzia.clienti VALUES ($1,$2,'Prova storico')",[id(991),a])
 await db.query("INSERT INTO agenzia.clienti_mandanti(id,agenzia_id,mandante_id,cliente_id,codice_cliente,ragione_sociale) VALUES ($1,$2,$3,$4,'PROVA-24','Prova storico')",[id(992),a,ma,id(991)])
 await db.query(`WITH giorni AS (
    SELECT (now() AT TIME ZONE 'Europe/Rome')::date AS oggi
   ), limiti AS (
    SELECT oggi,(oggi-interval '2 years')::date AS inizio FROM giorni
   ), documenti AS (
    INSERT INTO agenzia.ordini(agenzia_id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile)
    SELECT $1,$2,cliente,numero,giorno,stato,'EUR',12 FROM limiti,
     LATERAL (VALUES
      ($3::uuid,'OGGI',oggi,'inoltrato'),($3,'LIMITE',inizio,'storico_non_classificato'),
      ($3,'VECCHIO',inizio-1,'inoltrato'),($3,'FUTURO',oggi+1,'inoltrato'),
      ($3,'BOZZA',oggi,'bozza'),($3,'ATTESA',oggi,'da_inoltrare'),($4::uuid,'ALTRO',oggi,'inoltrato')
     ) AS casi(cliente,numero,giorno,stato)
    RETURNING id,numero
   )
   INSERT INTO agenzia.righe_ordine(agenzia_id,mandante_id,ordine_id,articolo_id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,netto_unitario,importo)
    SELECT $1,$2,id,CASE WHEN numero='LIMITE' THEN NULL ELSE $5::uuid END,1,'PROVA-24-A','Test storico',2,'pz',8,6,12 FROM documenti`,[a,ma,id(41),id(992),id(993)])
 const prima24=await check<PaginaVendite>('oggi incluso e limiti applicati prima della paginazione',call(vendite+'&limit=1'),200)
 assert.equal(prima24.altre,true);assert.equal(prima24.dati[0].numero,'OGGI');assert.equal(prima24.dati[0].data_ordine,prima24.al)
 const seconda24=await check<PaginaVendite>('limite di 24 mesi incluso e codice storico senza ID',call(vendite+'&limit=1&offset=1'),200)
 assert.equal(seconda24.altre,false);assert.equal(seconda24.dati[0].numero,'LIMITE');assert.equal(seconda24.dati[0].data_ordine,prima24.dal)
 assert.equal(Number(seconda24.dati[0].netto_unitario),6)
 const clienti24=await check<PaginaVendite>('altro cliente della stessa mandante isolato',call(vendite.replace(id(41),id(992))),200)
 assert.deepEqual(clienti24.dati.map(r=>r.numero),['ALTRO'])
 const vuota24=await check<PaginaVendite>('nessuna vendita di altro articolo',call(vendite.replace(id(41),id(992)).replace(id(993),id(82))),200)
 assert.deepEqual(vuota24.dati,[])
 const completa=await check<PaginaVendite>('consultazione estesa mantiene lo storico precedente ai 24 mesi',call(vendite.replace('&periodo=24m','')),200)
 assert.ok(completa.dati.some(r=>r.numero==='VECCHIO'))
 // Le vendite uniche riguardano il documento aperto, non la prima pagina di storico.
 const documenti24=await db.query<{numero:string;id:string}>(
   "SELECT numero,id FROM agenzia.ordini WHERE mandante_id=$1 AND numero IN ('OGGI','ALTRO','BOZZA','VECCHIO','LIMITE')",[ma])
 const ord24=Object.fromEntries(documenti24.rows.map(o=>[o.numero,o.id]))
 {
  const righe24=await db.query<{id:string;numero:string}>(`
   SELECT r.id,o.numero FROM agenzia.righe_ordine r JOIN agenzia.ordini o ON o.id=r.ordine_id
   WHERE o.mandante_id=$1 AND o.numero IN ('LIMITE','OGGI','ALTRO','VECCHIO')`,[ma])
  const chiavi=Object.fromEntries(righe24.rows.map(r=>[r.numero,r.id]))
  type StoricoOriginale={altre:boolean;dati:{numero:string;riga_id:string;precedente:{numero:string;netto_unitario:string}|null}[]}
  const originale=(riga:string,opzioni='')=>call(vendite+'&riga='+riga+opzioni)
  await check('riga di archivio non valida',originale('errata'),400)
  await check('riga di archivio solo in storico cliente a 24 mesi',call(hist+'&riga='+chiavi.OGGI),400)
  const recente=await check<StoricoOriginale>('originale recente con vendita precedente',originale(chiavi.OGGI),200)
  assert.deepEqual(recente.dati.map(r=>r.numero),['OGGI','LIMITE'])
  assert.equal(recente.dati[0].precedente?.numero,'LIMITE')
  assert.equal(Number(recente.dati[0].precedente?.netto_unitario),6)
  const aperta=await check<StoricoOriginale>('originale meno recente in prima posizione',originale(chiavi.LIMITE,'&limit=1'),200)
  assert.equal(aperta.dati[0].riga_id,chiavi.LIMITE)
  assert.equal(aperta.dati[0].precedente,null)
  assert.ok(aperta.altre)
  const seguito=await check<StoricoOriginale>('nessun duplicato, confronto cronologico invariato tra pagine',originale(chiavi.LIMITE,'&offset=1&limit=1'),200)
  assert.deepEqual(seguito.dati.map(r=>r.numero),['OGGI'])
  assert.equal(seguito.dati[0].precedente?.numero,'LIMITE')
  for(const n of ['ALTRO','VECCHIO']){
   const altre=await check<StoricoOriginale>('la selezione rispetta cliente e periodo '+n,originale(chiavi[n]),200)
   assert.deepEqual(altre.dati.map(r=>r.numero),['OGGI','LIMITE'])
  }
 }
 const uniche=(ordine:string,cliente=id(41))=>'/api/vendite-uniche?mandante='+ma+'&cliente='+cliente+'&ordine='+ordine
 type Uniche={articoli:string[]}
 await check('vendite uniche riservate',call(uniche(ord24.OGGI),'GET',''),401)
 await check('vendite uniche richiedono il catalogo',call(uniche(ord24.OGGI),'GET','reader'),403)
 await check('vendite uniche altra mandante negata',call(uniche(ord24.OGGI).replace(ma,mb)),403)
 await check('identificativo ordine obbligatorio',call(uniche('')),400)
 assert.deepEqual((await check<Uniche>('secondo ordine al limite dei 24 mesi senza ID articolo',call(uniche(ord24.OGGI)),200)).articoli,[])
 assert.deepEqual((await check<Uniche>('unica vendita per un altro cliente',call(uniche(ord24.ALTRO,id(992))),200)).articoli,[id(993)])
 assert.deepEqual((await check<Uniche>('unica vendita su un ordine diverso',call(uniche(ord24.OGGI,id(992))),200)).articoli,[])
 await db.query("INSERT INTO agenzia.articoli(id,agenzia_id,mandante_id,codice,descrizione) VALUES ($1,$2,$3,'PROVA-24-B','Test unico')",[id(994),a,ma])
 await db.query(`INSERT INTO agenzia.righe_ordine(agenzia_id,mandante_id,ordine_id,articolo_id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,netto_unitario,importo)
   SELECT $1,$2,o.id,CASE WHEN n=2 THEN NULL ELSE $3::uuid END,n,'PROVA-24-B','Test unico',2,'pz',8,6,12
   FROM agenzia.ordini o CROSS JOIN generate_series(2,3) AS n
   WHERE o.mandante_id=$2 AND o.numero IN ('OGGI','VECCHIO','BOZZA','ATTESA','FUTURO','ALTRO')`,[a,ma,id(994)])
 assert.deepEqual((await check<Uniche>('ordine misto con articolo ripetuto e altre vendite fuori ambito',call(uniche(ord24.OGGI)),200)).articoli,[id(994)])
 for(const numero of ['BOZZA','VECCHIO','LIMITE']){
   assert.deepEqual((await check<Uniche>('nessuna vendita unica su '+numero,call(uniche(ord24[numero])),200)).articoli,[])
 }
 const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
 const modificaLogo=(rev:number,file:string|null,user='editor')=>call(ditte+'/'+m.id,'PUT',user,{dati:ripresa.dati,revisione:rev,logo:file})
 const leggiLogo=()=>check<SchedaDitta>('scheda con logo',call(ditte+'/'+m.id+'?logo=1'),200)
 await check('logo riservato ai gestori',modificaLogo(1,logo,'limited'),403)
 await check('logo non immagine',modificaLogo(1,'data:image/png;base64,IA=='),400)
 await check('logo troppo grande',modificaLogo(1,logo+'a'.repeat(410000)),400)
 await check('carica logo',modificaLogo(1,logo),200)
 assert.equal((await leggiLogo()).logo,logo)
 await check('lettura logo riservata',call(ditte+'/'+m.id+'?logo=1','GET','limited'),404)
 await check('conflitto versione logo',modificaLogo(1,null),409)
 await check('modifica precedente senza cancellare logo',aggiornaDitta({...ripresa,revisione:2}),200)
 assert.equal((await leggiLogo()).logo,logo)
 assert.ok(!JSON.stringify(await listaDitte('editor')).includes(logo))
 await check('rimozione logo',modificaLogo(3,null),200)
 assert.equal((await leggiLogo()).logo,null)
 const conLogo=await check<{id:string}>('nuova ditta con logo',call(ditte,'POST','editor',{dati:{...datiM,nome:'Logo prova',partita_iva:'05234567899'},logo,revisione:null}),201)
 assert.equal((await check<SchedaDitta>('logo della nuova mandante',call(ditte+'/'+conLogo.id+'?logo=1'),200)).logo,logo)
 assert.equal(scontoRigaStorica({sconti_sequenza:[20,10],listino_unitario:100,netto_unitario:72}),'20% + 10%')
 assert.equal(scontoRigaStorica({sconti_sequenza:[],listino_unitario:100,netto_unitario:72}),'28% (calcolato)')
 assert.equal(scontoRigaStorica({sconti_sequenza:[],listino_unitario:0,netto_unitario:0}),'—')
 ok('sconti originali e differenza sul listino distinta')
 const ordineBase='/api/ordini?mandante='+ma+'&q='
 const fatture=await check<{dati:{collegati:{id:string;data_ordine:string}[]}[]}>('fatture con ordine consultabile',call('/api/fatture?mandante='+ma+'&q=&ordina=numero&verso=asc'),200)
 assert.equal(fatture.dati[0].collegati[0].id,id(51))
 assert.match(fatture.dati[0].collegati[0].data_ordine,/^\d{4}-\d{2}-\d{2}$/)
 for(const ordina of ['data','cliente','imponibile','stato','numero']){
  const lista=await check<{dati:{data_ordine:string;imponibile:string}[]}>('ordinamento '+ordina,call(ordineBase+'&ordina='+ordina+'&verso=asc'),200)
  if(ordina==='data')assert.ok(lista.dati.every((d,i)=>!i||d.data_ordine>=lista.dati[i-1].data_ordine))
  if(ordina==='imponibile')assert.ok(lista.dati.every((d,i)=>!i||Number(d.imponibile)>=Number(lista.dati[i-1].imponibile)))
 }
 await check('criterio sconosciuto',call(ordineBase+'&ordina=constructor'),400)
 await check('verso sconosciuto',call(ordineBase+'&verso=altro'),400)
 const mov='/api/movimenti-articolo?mandante='+ma+'&articolo='+id(993)
 type Tot={documenti:number;righe:number;clienti:number;da_verificare:number;conteggi:Record<string,number>;totali:{um:string;quantita:number;importo:number}[];dati:{numero:string;netto_unitario:number}[]}
 await check('statistiche non pubbliche',call(mov,'GET',''),401)
 await check('statistiche senza accesso catalogo',call(mov,'GET','reader'),403)
 await check('statistiche di altra mandante',call(mov.replace(ma,mb)),403)
 await check('articolo non della mandante',call(mov.replace(id(993),id(84))),404)
 await check('periodo invertito',call(mov+'&dal=2026-03-01&al=2026-02-01'),400)
 await check('periodo non valido',call(mov+'&dal=2026-02-30&al=2026-03-01'),400)
 const riepilogo=await check<Tot>('statistiche 24 mesi prima della paginazione',call(mov+'&limit=1'),200)
 assert.equal(riepilogo.documenti,3);assert.equal(riepilogo.clienti,2);assert.equal(riepilogo.dati.length,1)
 assert.equal(riepilogo.da_verificare,1);assert.equal(riepilogo.totali[0].quantita,6);assert.equal(riepilogo.totali[0].importo,36)
 assert.equal(riepilogo.conteggi.inseriti,2)
 const filtrato=await check<Tot>('cliente scelto e periodo inclusivo',call(mov+'&dal='+prima24.al+'&al='+prima24.al+'&cliente='+id(41)),200)
 assert.equal(filtrato.documenti,1);assert.equal(filtrato.dati[0].numero,'OGGI');assert.equal(filtrato.dati[0].netto_unitario,6)
 const aperti=await check<Tot>('ordini in attesa separati',call(mov+'&vista=inseriti'),200)
 assert.deepEqual(aperti.dati.map(d=>d.numero).sort(),['ATTESA','BOZZA'])
 const bozzeArt=await check<Tot>('ultime revisioni bozze per articolo',call(mov.replace(id(993),id(81))+'&vista=bozze&dal=2026-01-01&al=2026-12-31'),200)
 assert.ok(bozzeArt.documenti>0);assert.ok(bozzeArt.dati.every(d=>d.numero.startsWith('B-')))
 const duplicate=await check<Tot>('più righe dello stesso ordine',call(mov.replace(id(993),id(994))+'&cliente='+id(41)),200)
 assert.equal(duplicate.documenti,1);assert.equal(duplicate.righe,2);assert.equal(duplicate.totali[0].quantita,4)
 await db.query(`WITH doc AS (
   INSERT INTO agenzia.ordini(agenzia_id,mandante_id,cliente_mandante_id,numero,data_ordine,stato,valuta,imponibile)
   VALUES ($1,$2,$3,'10',$4,'inoltrato','USD',15),($1,$2,$3,'2',$4,'inoltrato','EUR',10)
   RETURNING id,numero,imponibile
  ) INSERT INTO agenzia.righe_ordine(agenzia_id,mandante_id,ordine_id,articolo_id,posizione,codice_snapshot,descrizione_snapshot,quantita,um,listino_unitario,netto_unitario,importo)
    SELECT $1,$2,id,$5,1,'PROVA-24-A','Prova',1,CASE WHEN numero='2' THEN 'kg' ELSE 'pz' END,20,imponibile,imponibile FROM doc`,
   [a,ma,id(41),prima24.al,id(993)])
 const distinti=await check<Tot>('statistiche separate per valuta e unità',call(mov),200)
 assert.equal(distinti.totali.length,3)
 for(const verso of ['desc','asc']){
  const p=await check<{dati:{numero:string}[]}>('ordine numerico '+verso,call(ordineBase+'&ordina=numero&verso='+verso+'&limit=1'),200)
  assert.equal(p.dati[0].numero,verso==='asc'?'2':'10')
 }
 // L'originale segue la revisione, inclusi i retry, senza mai diventare un allegato email.
 {
  const d=data(),prezzo=await check<CalcoloBozza>('calcolo prima degli allegati',calc(d),200)
  const pdfFile={...file,filename:'Acquisto cliente.PDF'}
  const foto={filename:'Pagina 2.png',content:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
  const docId=id(8601),bozza={id:docId,revisione:0,dati:d,versione_calcolo:prezzo.versione_calcolo}
  const invia={...bozza,originali:[pdfFile,foto]}
  await check('originali vietati senza scrittura',save(invia,'reader'),403)
  await check('nessun file nel calcolo',calc({...d,originali:[foto]}),400)
  await check('un prezzo non aggiornato impedisce anche il caricamento',save({...invia,versione_calcolo:'0'.repeat(32)}),409)
  for(const falso of [
    {...foto,filename:'../ordine.png'},{...foto,filename:'ordine.exe'},{...foto,filename:'foto.jpg'},
    {...foto,filename:'ordine.pdf'},{...foto,content:'non un file'},{...foto,content:''},
    {...foto,filename:'foto.png\n'},{...foto,filename:'a'.repeat(160)+'.png'},
    {...foto,filename:'ordine.docx'}, {...foto,filename:'ordine.webp'}
  ])await check('originale non valido respinto',save({...invia,originali:[pdfFile,falso]}),400)
  const mailOrdine={filename:'Ordine cliente.EML',content:Buffer.from('From: Test <client@example.org>\r\nDate: Sun, 27 Dec 2026 10:00:00 +0100\r\nSubject: Ordine\r\n 4\r\n\r\nTesto').toString('base64')}
  // Intestazione e nomi dei flussi di una fixture strutturale, senza dipendenze Outlook.
  const composto=Buffer.alloc(1536)
  composto.write('d0cf11e0a1b11ae1',0,'hex')
  composto.writeUInt16LE(3,26);composto.writeUInt16LE(0xfffe,28);composto.writeUInt16LE(9,30)
  const voce=(i:number,nome:string,tipo:number)=>{
   const offset=512+i*128
   composto.write(nome+'\0',offset,'utf16le')
   composto.writeUInt16LE((nome.length+1)*2,offset+64);composto[offset+66]=tipo
  }
  voce(0,'Root Entry',5);voce(1,'__properties_version1.0',2)
  await check('contenitore OLE privo della classe messaggio',save({...bozza,originali:[{filename:'ordine.msg',content:composto.toString('base64')}]}),400)
  voce(2,'__substg1.0_001A001F',2)
  const msgOrdine={filename:'Ordine.MSG',content:composto.toString('base64')}
  for(const falso of [{...foto,filename:'ordine.eml'},{...mailOrdine,filename:'ordine.msg'},{...msgOrdine,filename:'ordine.eml'},{...mailOrdine,filename:'archivio.pst'}]){
   await check('messaggio Outlook non valido respinto',save({...bozza,originali:[falso]}),400)
  }
  const emailProva=[mailOrdine,msgOrdine]
  const conMail=await check<BozzaSalvata>('messaggi ricevuti come originali',save({...bozza,id:id(8688),originali:emailProva}),201)
  assert.equal(conMail.originali?.length,2)
  for(const [i,meta] of conMail.originali!.entries()){
   const download=url('/'+conMail.id+'/originali/'+meta.id)
   assert.deepEqual(await check('email conservata integralmente',call(download),200),emailProva[i])
   await check('altra agenzia esclusa dalle email',call(download.replace(ma,mb),'GET','other'),404)
  }
  await check('limite sul numero dei file',save({...invia,originali:Array(9).fill(foto)}),400)
  await check('limite sulla somma delle dimensioni',save({...invia,originali:[{...pdfFile,content:Buffer.alloc(10*1024*1024).toString('base64')},foto]}),400)
  await check('nessun superamento del limite ordinario per la testata',save({...invia,dati:{...d,note:'x'.repeat(100000)}}),413)
  await check('due file identici annullano tutto',save({...invia,originali:[foto,{...foto,filename:'copia.png'}]}),409)
  await check('nessuna bozza parziale dopo il rifiuto',call(url('/'+docId)),404)
  const uno=await check<BozzaSalvata>('ordine con PDF e scansione',save(invia),201)
  assert.deepEqual(uno.calcolo,prezzo)
  assert.deepEqual(uno.originali?.map(o=>[o.nome,o.revisione,o.operatore]),[[pdfFile.filename,1,'Editor'],[foto.filename,1,'Editor']])
  assert.ok(!JSON.stringify(uno).includes(foto.content))
  const link=url('/'+docId+'/originali/'+uno.originali![0].id)
  const ripetuto=await check<BozzaSalvata>('stessa richiesta senza doppia registrazione',save(invia),201)
  assert.deepEqual(ripetuto.originali,uno.originali)
  await check('retry senza file in conflitto',save(bozza),409)
  await check('retry con nome diverso in conflitto',save({...invia,originali:[{...pdfFile,filename:'altro.pdf'},foto]}),409)
  await check('retry da altro utente in conflitto',save(invia,'limited'),409)
  await check('download senza login',call(link,'GET',''),401)
  await check('download per altra bozza escluso',call(link.replace(docId,saved.id)),404)
  await check('download per mandante non autorizzata',call(link.replace(ma,mc)),403)
  await check('download per altra agenzia escluso',call(link.replace(ma,mb),'GET','other'),404)
  await check('modifica di un file archiviato esclusa',call(link,'PUT','editor',foto),405)
  await assert.rejects(withIdentity('editor',tx=>tx.query('DELETE FROM agenzia.originali_ordine'),true),e=>(e as {code:string}).code==='42501')
  assert.equal((await withIdentity('other',tx=>tx.query('SELECT id FROM agenzia.originali_ordine'))).rows.length,0)
  assert.deepEqual(await check('lettura dei byte originali',call(link,'GET','reader'),200),pdfFile)
  const due=await check<BozzaSalvata>('revisione senza nuovi file conserva lo storico',save({...bozza,revisione:1}),200)
  assert.deepEqual(due.originali,uno.originali)
  await check('retry con aggiunta tardiva respinto',save({...bozza,revisione:1,originali:[foto]}),409)
  await check('file già presente blocca la nuova revisione',save({...bozza,revisione:2,originali:[foto]}),409)
  const dopoErrore=await check<BozzaSalvata>('nessuna revisione fantasma dopo errore allegato',call(url('/'+docId)),200)
  assert.equal(dopoErrore.revisione,2)
  assert.deepEqual(dopoErrore.originali,uno.originali)
  const terzo={filename:'Rettifica.pdf',content:Buffer.from(longPdf.output('arraybuffer')).toString('base64')}
  await check('rettifica senza sovrascrittura',save({...bozza,revisione:2,originali:[terzo]}),200)
  const tre=await check<BozzaSalvata>('riapertura mostra tutti gli originali',call(url('/'+docId)),200)
  assert.deepEqual(tre.originali?.map(o=>o.revisione),[3,1,1])
  assert.deepEqual(await check('prima scansione ancora leggibile',call(link),200),pdfFile)
  assert.ok(!pdfBozza(tre,'Mandante prova',true).output().includes(pdfFile.filename))
  await check('simulazione riepilogo con originali riservati',call(mail,'POST','editor',{...posta,id:id(8602),ordine:{id:docId,revisione:3}}),201)
  const allegati=(await db.query<{allegati:{nome:string}[]}>('SELECT allegati FROM agenzia.invio_email WHERE bozza_id=$1',[docId])).rows[0].allegati
  assert.equal(allegati.length,1);assert.ok(allegati[0].nome.startsWith('Riepilogo-B-'))
  assert.equal((await db.query('SELECT id FROM agenzia.documenti_interni')).rows.length,1)
  await check('originale per bozza collegata allo storico',save({...bozza,id:id(51),revisione:1,originali:[foto]}),200)
  const ordineLetto=await check<BozzaSalvata>('originale consultabile anche da Ordini e fatture',call('/api/ordini/'+id(51)+'/righe'),200)
  assert.equal(ordineLetto.originali?.[0].nome,foto.filename)
  assert.equal(ordineLetto.originali?.[0].revisione,2)
  assert.deepEqual((await check<BozzaSalvata>('nessun originale trasferito al riordino',call(url('/'+id(705))),200)).originali,[])
  const lista=await check<{dati:{id:string;n_originali:number}[]}>('elenco espone il solo conteggio',call(url()),200)
  assert.equal(lista.dati.find(x=>x.id===docId)?.n_originali,3)
  const grande={filename:'Scansione.pdf',content:Buffer.concat([Buffer.from('%PDF-1.6\n'),Buffer.alloc(10*1024*1024-14,32),Buffer.from('%%EOF')]).toString('base64')}
  const limite=await check<BozzaSalvata>('originale alla dimensione massima ammessa',save({...bozza,id:id(8603),originali:[grande]}),201)
  assert.equal(limite.originali?.[0].byte,10*1024*1024)
  const scaricato=await check<typeof grande>('download integrale di 10 MB',call(url('/'+limite.id+'/originali/'+limite.originali![0].id)),200)
  assert.equal(scaricato.content===grande.content,true)
  await check('richiesta oltre il limite bloccata prima della scrittura',save({...bozza,id:id(8604),originali:[grande,grande]}),413)
 }
 {
  type Calendario=import('./src/lib/promemoria').CalendarioConsegne
  type Anteprima=import('./src/lib/promemoria').AnteprimaPromemoria
  const path='/api/miei-promemoria?vista=consegne'
  const elenco=async (filtri='',utente='editor')=>check<Calendario>('calendario delle consegne '+filtri,call(path+filtri,'GET',utente),200)
  const taskCount=async()=> (await db.query<{num:number}>('SELECT count(*)::int AS num FROM agenzia.promemoria')).rows[0].num
  const n=await taskCount()
  await check('calendario protetto',call(path,'GET',''),401)
  await check('calendario richiede permesso clienti e ordini',call(path,'GET','reader'),403)
  await check('calendario di altra agenzia',call(path+'&mandante='+ma,'GET','other'),403)
  await check('mandante estranea esclusa dalle consegne',call(path+'&mandante='+mb),403)
  await check('calendario in sola lettura',call(path,'PUT','editor',{}),405)
  await check('periodo inesistente',call(path+'&periodo=ieri'),400)
  const vuoto=await elenco()
  assert.equal(vuoto.tutte,0)
  const oggi=vuoto.data_oggi
  const giorno=(delta:number)=>new Date(Date.parse(oggi+'T00:00:00Z')+86400000*delta).toISOString().slice(0,10)
  const senza={...data(),consegna:'Prima mattina',note:'Nota interna riservata'}
  const base=await check<CalcoloBozza>('consegna libera senza data',calc(senza),200)
  for(const s of ['31/02/2027','2027-02-29','2028-04-31','2026-03-20T00:00:00Z','0000-01-01']){
   await check('data indicativa non valida '+s,calc({...senza,data_consegna:s}),400)
  }
  await check('stampa cliente richiede data',calc({...senza,data_consegna_cliente:true}),400)
  await check('data non valida rifiutata anche in salvataggio',save({id:id(9610),revisione:0,dati:{...senza,data_consegna:'2028-04-31'},versione_calcolo:base.versione_calcolo}),400)
  const conData=async (numero:number,rev:number,data_consegna?:string,stampa=false)=>{
   const dati={...senza,riferimento:'Spedizione D'+numero,data_consegna,data_consegna_cliente:stampa?true:undefined}
   const c=await check<CalcoloBozza>('calcolo con indicazione di consegna',calc(dati),200)
   assert.equal(c.imponibile,base.imponibile)
   assert.deepEqual(c.righe,base.righe)
   const payload={id:id(numero),revisione:rev,dati,versione_calcolo:c.versione_calcolo}
   const b=await check<BozzaSalvata>('salvataggio con indicazione di consegna',save(payload),rev?200:201)
   assert.equal(b.dati.data_consegna,data_consegna)
   return b
  }
  const iniziale=await conData(9610,0,oggi)
  const vecchia=await conData(9611,0,giorno(-1))
  await conData(9612,0,giorno(7))
  await conData(9613,0,giorno(8))
  await conData(9614,0,giorno(1))
  const cal=await elenco('&mandante='+ma)
  assert.deepEqual([cal.tutte,cal.oggi,cal.passate,cal.prossime,cal.future],[5,1,1,2,1])
  assert.deepEqual(cal.dati.map(c=>c.data_consegna),[-1,0,1,7,8].map(giorno))
  assert.ok(!JSON.stringify(cal).includes('Nota interna riservata'))
  assert.deepEqual((await elenco('&periodo=passate')).dati.map(c=>c.id),[vecchia.id])
  assert.deepEqual((await elenco('&periodo=oggi')).dati.map(c=>c.id),[iniziale.id])
  assert.deepEqual((await elenco('&periodo=prossime')).dati.map(c=>c.data_consegna),[giorno(1),giorno(7)])
  assert.equal((await elenco('&q=spedizione%20d9610')).tutte,1)
  assert.equal((await elenco('&q=B-'+iniziale.numero)).dati[0].id,iniziale.id)
  assert.equal((await elenco('&offset=1')).dati.length,4)
  assert.equal((await elenco('','other')).tutte,0)
  const lettura=await check<BozzaSalvata>('data e note di consegna rilette',call(url('/'+iniziale.id)),200)
  assert.equal(lettura.dati.data_consegna,oggi);assert.equal(lettura.dati.consegna,senza.consegna)
  const bozzaLista=await check<{dati:{id:string;data_consegna:string}[]}>('data nella lista bozze',call(url()+'&q=D9610'),200)
  assert.equal(bozzaLista.dati[0].data_consegna,oggi)
  const prom='/api/promemoria?mandante='+ma+'&tipo=bozza&id='+iniziale.id+'&revisione='
  const dataIt=(s:string)=>s.split('-').reverse().join('/')
  for(const q of ['1','1&posizione=1']){
   const p=await check<Anteprima>('data nei riferimenti del promemoria',call(prom+q),200)
   assert.ok(p.riferimenti.includes('Consegna indicativa del '+dataIt(oggi)))
  }
  const aggiornata=await conData(9610,1,'2028-02-29',true)
  const calendario=await elenco('&q=D9610')
  assert.equal(calendario.tutte,1);assert.equal(calendario.dati[0].data_consegna,'2028-02-29')
  assert.equal(calendario.dati[0].revisione,2)
  await check('il vecchio promemoria richiede riapertura',call(prom+'1'),409)
  assert.ok(pdfBozza(aggiornata,'Prova',true).output().includes('29/02/2028'))
  const tolta=await conData(9610,2)
  assert.equal(tolta.dati.data_consegna_cliente,undefined)
  assert.equal((await elenco('&q=D9610')).tutte,0)
  assert.equal((await db.query<{s:string}>("SELECT dati->>'data_consegna' s FROM agenzia.revisioni_bozza WHERE bozza_id=$1 AND revisione=1",[iniziale.id])).rows[0].s,oggi)
  assert.equal(await taskCount(),n)
  ok('consegne aggiornate senza duplicati, email o attività automatiche')
 }
 console.log('BOZZE: '+checks+' controlli superati')
}finally{await db.close()}
