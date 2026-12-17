import {z} from 'zod'
import type {WithIdentity} from './api'
import {fileSchema,validFile} from './mail'

const archivio=z.object({
 documenti:z.array(z.object({file:fileSchema,mandanti:z.array(z.uuid()).min(1).max(100)}).strict()).min(1).max(8)
}).strict()
const verifica=z.object({impronte:z.array(z.string().regex(/^[0-9a-f]{64}$/)).min(1).max(8)}).strict()
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
const fail=(error:string,status=400)=>json({error},status)

export async function repositoryApi<C>(req:Request,url:URL,identity:C,session:WithIdentity<C>){
 const m=url.searchParams.get('mandante'),id=url.searchParams.get('id')
 const q=url.searchParams.get('q')?.trim()??'',offset=Number(url.searchParams.get('offset')??0)
 if(!z.uuid().safeParse(m).success||(id!==null&&!z.uuid().safeParse(id).success)||q.length>160||!Number.isInteger(offset)||offset<0||offset>999999)return fail('Parametri non validi')
 const post=req.method==='POST'
 if(post&&!req.headers.get('content-type')?.startsWith('application/json'))return fail('Formato non valido',415)
 const body=post?await req.json().catch(()=>null):null
 const lookup=post?verifica.safeParse(body).data:null
 const payload=post&&!lookup?archivio.safeParse(body).data:null
 if(post&&!lookup&&!payload)return fail('Scegli un file e almeno una ditta mandante per documento.')
 if(payload&&(payload.documenti.reduce((n,d)=>n+Buffer.byteLength(d.file.content,'base64'),0)>10485760||
    !payload.documenti.every(d=>validFile(d.file))))return fail('Carica file PDF, XLS o XLSX validi, fino a 10 MB in totale.')
 return session(identity,async db=>{
  const ctx=(await db.query(`SELECT i.agenzia_id,agenzia.puo_leggere(i.agenzia_id,$1,'clienti.scrivi') AS scrivi
    FROM agenzia.identita_corrente() i WHERE agenzia.puo_leggere(i.agenzia_id,$1,'clienti.leggi')`,[m])).rows[0]
  if(!ctx||post&&!ctx.scrivi)return fail('Accesso negato',403)
  if(lookup){
   const rows=(await db.query(`SELECT DISTINCT encode(d.impronta,'hex') AS impronta FROM agenzia.documenti_interni d
     WHERE d.agenzia_id=$1 AND d.impronta IN (SELECT decode(h,'hex') FROM unnest($2::text[]) h)`,[ctx.agenzia_id,lookup.impronte])).rows
   return json({presenti:rows.map(r=>r.impronta)})
  }
  if(payload){
   let aggiunte=0
   for(const {file,mandanti} of payload.documenti){
    const row=(await db.query("SELECT agenzia.archivia_documento($1,decode($2,'base64'),$3::uuid[]) AS n",
      [file.filename,file.content,mandanti])).rows[0]
    aggiunte+=Number(row.n)
   }
   return json({aggiunte},aggiunte?201:200)
  }
  if(id){
   const file=(await db.query(`SELECT c.nome AS filename,encode(d.contenuto,'base64') AS content FROM agenzia.cartelle_documenti c
      JOIN agenzia.documenti_interni d ON d.id=c.documento_id AND c.agenzia_id=d.agenzia_id
      WHERE c.agenzia_id=$1 AND c.mandante_id=$2 AND c.documento_id=$3`,[ctx.agenzia_id,m,id])).rows[0]
   return file?json({filename:file.filename,content:String(file.content).replace(/\s/g,'')}):fail('Documento non disponibile in questa cartella.',404)
  }
  const rows=(await db.query(`SELECT c.documento_id AS id,c.nome,c.inserito,octet_length(d.contenuto) AS byte,encode(d.impronta,'hex') AS impronta
    FROM agenzia.cartelle_documenti c JOIN agenzia.documenti_interni d ON d.id=c.documento_id AND c.agenzia_id=d.agenzia_id
    WHERE c.agenzia_id=$1 AND c.mandante_id=$2 AND strpos(lower(c.nome),lower($3))>0
    ORDER BY c.inserito DESC,c.documento_id LIMIT 26 OFFSET $4`,[ctx.agenzia_id,m,q,offset])).rows
  return json({dati:rows.slice(0,25),altre:rows.length>25})
 },!!payload)
}
