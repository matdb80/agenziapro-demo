import {strict as assert} from 'node:assert'
import {mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileMaker59,leggiCSV,schemaMappa} from './server/storico/tracciato'
import {annulla,apriProva,simula} from './server/storico/staging'

const dir=await mkdtemp(join(tmpdir(),'prova-storico-'))
const csv=join(dir,'a.csv'), altro=join(dir,'b.csv')
const riga=(extra:Record<number,string>={})=>{
  const campi=Array<string>(59).fill('')
  const dati:Record<number,string>={
    1:'2025',2:'001A',3:'ART-01',4:'150',5:'14,600859525',8:'28/02/2025',9:'Esempio "test", blu\nseconda riga',
    11:'2190,12892875',12:'1',17:'Cliente campione',20:'AB',21:'AB',...extra}
  for(const [k,v] of Object.entries(dati))campi[Number(k)-1]=v
  return campi
}
const serializza=(r:string[])=>r.map(v=>'"'+v.replaceAll('"','""')+'"').join(',')
const dati=[riga(),riga({3:'ART-02',4:'2',5:',496627875',11:',99325575',12:'2'}),riga({3:'',4:'',5:'',11:'15',12:'3'}),
  riga({2:'002',8:'29/02/2025',20:'XX',11:'0'}),riga({17:'Diverso',12:'01'}),riga()]
const formato=(rows:string[][])=>'\uFEFF'+rows.map(serializza).join('\r\n')+'\r\n'
const db=await apriProva()
try{
  await writeFile(csv,formato(dati))
  const a=await simula(db,csv,fileMaker59)
  assert.equal(a.aggiunti,6)
  assert.deepEqual(a.controlli,{registrati:6,ripetizioniInterne:1,esempiRipetizioni:[[1,6]],giaInAltriFile:0,
    gruppiCandidati:2,massimoRigheCodificate:4,oltre60:0,oltre500:0,posizioniRipetute:1,denominazioniDiverse:1})
  assert.deepEqual(a.rapporto.primePosizioni.importo_senza_codice,[3])
  assert.equal(a.rapporto.scartiImporto,1)
  assert.equal(a.rapporto.differenzeTreDecimali,4)
  assert.equal(a.rapporto.motivi.data_non_valida,1)
  assert.equal(a.rapporto.motivi.sigle_diverse,1)
  assert.equal(a.rapporto.motivi.importo_senza_codice,1)
  assert.equal(a.rapporto.confrontabili,5)
  assert.equal(a.rapporto.sommaImportiConfrontabili,'6571.38')
  assert.equal(a.rapporto.ambigui,2)
  assert.equal(JSON.stringify(a).includes('Cliente campione'),false)
  const copie=await db.query<{campi:string[];esito:string}>(`SELECT dati_originali->'campi' AS campi,esito
    FROM agenzia.record_staging WHERE lotto_id=$1 ORDER BY posizione`,[a.id])
  assert.deepEqual(copie.rows.map(x=>x.campi),dati)
  assert.ok(copie.rows.every(x=>['da_verificare','ambiguo'].includes(x.esito)))
  console.log('OK · campi integri, virgolette, UTF-8 BOM, multilinea, decimali, chiavi e righe speciali')
  await writeFile(altro,formato(dati))
  const idem=await simula(db,altro,fileMaker59)
  assert.equal(idem.id,a.id)
  assert.equal(idem.aggiunti,0)
  await writeFile(altro,formato([riga(),riga({2:'003'})]))
  const b=await simula(db,altro,fileMaker59)
  assert.equal(b.controlli.giaInAltriFile,1)
  assert.equal(b.aggiunti,2)
  await annulla(db,a.id)
  await assert.rejects(annulla(db,a.id))
  await assert.rejects(simula(db,csv,fileMaker59))
  assert.equal((await simula(db,altro,fileMaker59)).controlli.giaInAltriFile,0)
  assert.equal((await db.query('SELECT * FROM agenzia.ordini')).rows.length,0)
  console.log('OK · file rinominato, sovrapposizione, annullamento logico, nessun ordine creato')
  const h=Array.from({length:59},(_,i)=>'Colonna'+(i+1))
  const profilato={...fileMaker59,intestazioni:h,separatore:';' as const}
  await writeFile(csv,h.join(';')+'\n'+serializza(riga()).replaceAll('","','";"'))
  assert.equal((await leggiCSV(csv,profilato)).record,1)
  await assert.rejects(leggiCSV(csv,{...profilato,intestazioni:[...h].reverse()}))
  assert.equal(schemaMappa.safeParse({...fileMaker59,posizioni:{...fileMaker59.posizioni,anno:2}}).success,false)
  for(const nonValido of ['','troppo,corto','"non chiuso',formato([riga()])+'\0',Buffer.from([0xff,0xff])]){
    await writeFile(csv,nonValido)
    await assert.rejects(simula(db,csv,fileMaker59))
  }
  await writeFile(csv,formato(Array.from({length:405},(_,i)=>riga({12:String(i+1)}))))
  await db.exec("ALTER TABLE agenzia.record_staging ADD CONSTRAINT ferma_secondo_pacchetto CHECK(posizione<404)")
  await assert.rejects(simula(db,csv,fileMaker59),(e:unknown)=>(e as {code:string}).code==='23514')
  assert.equal((await db.query('SELECT id FROM agenzia.lotti_import')).rows.length,2)
  assert.equal((await db.query('SELECT posizione FROM agenzia.record_staging')).rows.length,8)
  await assert.rejects(db.transaction(async tx=>{
    await tx.exec('SET LOCAL ROLE agenziapro_runtime')
    await tx.query('SELECT * FROM agenzia.record_staging')
  }),(e:unknown)=>(e as {code:string}).code==='42501')
  console.log('OK · profilo con intestazioni, input errati, rollback secondo blocco, isolamento utente')
}finally{
  await db.close()
  await rm(dir,{recursive:true,force:true})
}
