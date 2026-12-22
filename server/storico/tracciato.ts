import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {parse} from 'csv-parse'
import {Decimal} from 'decimal.js'
import {z} from 'zod'

// Operazioni decimali con margine per il prodotto di due valori di 35 cifre.
const Valore=Decimal.clone({precision:80,rounding:Decimal.ROUND_HALF_UP})
const indice=z.number().int().positive()
export const schemaMappa=z.object({
  campi:indice.max(512),
  separatore:z.enum([',',';','\t']),
  intestazioni:z.array(z.string()).optional(),
  posizioni:z.object({
    anno:indice, numero:indice, codice:indice, quantita:indice, netto:indice,
    data:indice, importo:indice, riga:indice, cliente:indice, sigla1:indice, sigla2:indice
  }).strict()
}).strict().refine(m=>{
  const indici=Object.values(m.posizioni)
  return Math.max(...indici)<=m.campi&&new Set(indici).size===indici.length&&
    (!m.intestazioni||m.intestazioni.length===m.campi)
},'Posizioni non valide o intestazioni errate')
export type Mappa=z.infer<typeof schemaMappa>
export const fileMaker59:Mappa={
  campi:59,separatore:',',
  posizioni:{anno:1,numero:2,codice:3,quantita:4,netto:5,data:8,importo:11,riga:12,cliente:17,sigla1:20,sigla2:21}
}
export const impronta=(s:string)=>createHash('sha256').update(s).digest('hex')
export const versione=(m:Mappa)=>'ordini-v1-'+impronta(JSON.stringify(m))
export type RecordAnalizzato={
  posizione:number
  campi:string[]
  problemi:string[]
}

export class ErroreStorico extends Error {}
function decimale(s:string){
  const v=s.trim()
  if(v.length>36||!/^[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(v))return null
  return new Valore(v.replace(',','.'))
}
function dataISO(s:string){
  const parts=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim())
  if(!parts)return null
  const iso=parts[3]+'-'+parts[2].padStart(2,'0')+'-'+parts[1].padStart(2,'0')
  const d=new Date(iso+'T00:00:00Z')
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===iso?iso:null
}
const contatori=()=>({record:0,conCodice:0,senzaCodice:0,confrontabili:0,scartiImporto:0,
  differenzeTreDecimali:0,ambigui:0})
type Conteggi=ReturnType<typeof contatori>
export type Rapporto=Conteggi&{
  sha256:string; byte:number; versione:string; primaData:string|null; ultimaData:string|null
  perAnno:Record<string,Conteggi>; motivi:Record<string,number>; primePosizioni:Record<string,number[]>; sommaImportiConfrontabili:string
}

export async function leggiCSV(file:string,config:Mappa,acquisisci?:(r:RecordAnalizzato)=>Promise<void>){
  const m=schemaMappa.parse(config)
  const p=m.posizioni
  const fonte=createHash('sha256')
  const report:Rapporto={...contatori(),sha256:'',byte:0,versione:versione(m),primaData:null,ultimaData:null,
    perAnno:{},motivi:{},primePosizioni:{},sommaImportiConfrontabili:'0.00'}
  // Nessun dato commerciale nel rapporto. La somma è solo una quadratura tecnica.
  let somma=new Valore(0), numeroRecord=0
  async function* verifica(stream:AsyncIterable<Buffer>){
    const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
    for await(const buf of stream){
      fonte.update(buf)
      report.byte+=buf.length
      const chunk=decoder.decode(buf,{stream:true})
      if(chunk.includes('\0'))throw new ErroreStorico('Carattere nullo non ammesso nel CSV.')
      yield chunk
    }
    yield decoder.decode()
  }
  await pipeline(createReadStream(file),verifica,parse({
    bom:true,delimiter:m.separatore,cast:false,skip_empty_lines:false,max_record_size:2*1024*1024,
    relax_column_count:true,columns:false
  }),async (rows:AsyncIterable<string[]>)=>{
    for await(const r of rows){
      numeroRecord++
      if(r.length!==m.campi)throw new ErroreStorico('Numero di campi errato al record '+numeroRecord+'.')
      if(numeroRecord===1&&m.intestazioni){
        if(!m.intestazioni.every((v,i)=>r[i]===v))throw new ErroreStorico('Intestazioni diverse dal profilo.')
        continue
      }
      const col=(k:keyof typeof p)=>r[p[k]-1]
      const problemi:string[]=[]
      const anno=col('anno'),data=dataISO(col('data'))
      const annoData=data?.slice(0,4)??'senza_data'
      const annuale=report.perAnno[annoData]??=contatori()
      const conta=(k:keyof Conteggi)=>{report[k]++;annuale[k]++}
      conta('record')
      if(!data)problemi.push('data_non_valida')
      else{
        if(anno!==annoData)problemi.push('anno_incoerente')
        if(!report.primaData||data<report.primaData)report.primaData=data
        if(!report.ultimaData||data>report.ultimaData)report.ultimaData=data
      }
      if(!anno.trim()||!col('numero').trim()||!col('sigla2').trim())problemi.push('chiave_incompleta')
      if(col('numero')!==col('numero').trim())problemi.push('numero_con_spazi_esterni')
      if(!col('cliente').trim())problemi.push('cliente_assente')
      if(col('sigla1')!==col('sigla2'))problemi.push('sigle_diverse')
      const q=decimale(col('quantita')), e=decimale(col('netto')), k=decimale(col('importo'))
      if(!col('codice').trim()){
        conta('senzaCodice')
        problemi.push('riga_da_classificare')
        if(col('importo').trim())problemi.push('importo_senza_codice')
      }else{
        conta('conCodice')
        if(!/^0*[1-9]\d*$/.test(col('riga')))problemi.push('posizione_non_valida')
        if(!q||!e||!k)problemi.push('valori_incompleti_o_non_numerici')
        else{
          conta('confrontabili')
          if(q.lte(0)||e.lt(0)||k.lt(0))problemi.push('segno_da_verificare')
          const cent=k.toDecimalPlaces(2)
          somma=somma.plus(cent)
          if(!q.mul(e).toDecimalPlaces(2).eq(cent)){
            conta('scartiImporto')
            problemi.push('totale_incoerente')
          }
          if(!q.mul(e.toDecimalPlaces(3)).toDecimalPlaces(2).eq(cent))conta('differenzeTreDecimali')
        }
      }
      if(problemi.length)conta('ambigui')
      for(const codice of problemi){
        report.motivi[codice]=(report.motivi[codice]??0)+1
        const posizioni=report.primePosizioni[codice]??=[]
        if(posizioni.length<10)posizioni.push(numeroRecord)
      }
      if(acquisisci)await acquisisci({posizione:numeroRecord,campi:r,problemi})
    }
  })
  if(!report.record)throw new ErroreStorico('Il file è vuoto o contiene solo le intestazioni.')
  report.sommaImportiConfrontabili=somma.toFixed(2)
  report.sha256=fonte.digest('hex')
  return report
}
