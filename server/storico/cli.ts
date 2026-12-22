import {readFile} from 'node:fs/promises'
import {parseArgs} from 'node:util'
import {ErroreStorico,fileMaker59,leggiCSV,schemaMappa} from './tracciato'
import {apriProva,annulla,simula} from './staging'

async function esegui(){
  const {values,positionals}=parseArgs({allowPositionals:true,options:{
    mappa:{type:'string'},simula:{type:'boolean'},annulla:{type:'boolean'},help:{type:'boolean'}
  }})
  if(values.help||!positionals.length){
    console.log('npm run storico -- [--mappa profilo.json] [--simula [--annulla]] file.csv [altro.csv ...]')
    if(!values.help)process.exitCode=2
    return
  }
  if(values.annulla&&!values.simula)throw new ErroreStorico('Usare --annulla insieme a --simula.')
  const mappa=values.mappa?schemaMappa.parse(JSON.parse(await readFile(values.mappa,'utf8'))):fileMaker59
  const db=values.simula?await apriProva():null
  try{
    const esiti:(Awaited<ReturnType<typeof simula>>|{rapporto:Awaited<ReturnType<typeof leggiCSV>>})[]=[]
    for(const file of positionals){
      const risultato=db?await simula(db,file,mappa):{rapporto:await leggiCSV(file,mappa)}
      esiti.push(risultato)
    }
    const annullati:string[]=[]
    if(db&&values.annulla){
      for(const r of esiti)if('id' in r&&r.aggiunti){await annulla(db,r.id);annullati.push(r.id)}
    }
    console.log(JSON.stringify({modalita:db?'simulazione locale temporanea':'analisi senza database',
      ordiniOperativiCreati:0,esiti,annullati},null,2))
  }finally{await db?.close()}
}
// Non includere nel log la riga sorgente, il contenuto della query o il nome del cliente.
esegui().catch(e=>{
  console.error(e instanceof ErroreStorico?e.message:'Prova interrotta. Verifica file, codifica UTF-8, profilo CSV e risorse locali.')
  process.exitCode=1
})
