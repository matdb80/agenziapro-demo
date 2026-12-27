import {z} from 'zod'
import {consegne} from './consegne'
import type {ScopedQuery} from './api'

const aggiornamento=z.strictObject({id:z.uuid(),revisione:z.int().positive().max(2147483646),completato:z.boolean()})
const filtri=z.strictObject({
 vista:z.enum(['ricevuti','inviati','agenzia']).default('ricevuti'),
 stato:z.enum(['aperti','completati','tutti']).default('aperti'),
 mandante:z.uuid().optional(),q:z.string().trim().max(120).default(''),
 offset:z.coerce.number().int().min(0).max(999999).default(0)
})
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
export async function areaPromemoria(db:ScopedQuery,req:Request,url:URL,user:Record<string,unknown>){
 if(url.searchParams.get('vista')==='consegne'){
  if(req.method!=='GET')return json({error:'Il calendario è in sola lettura.'},405)
  return consegne(db,url,user.agenzia_id)
 }
 if(req.method==='PUT'){
  if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Formato non valido.'},415)
  const b=aggiornamento.safeParse(await req.json().catch(()=>null)).data
  if(!b)return json({error:'Dati non validi.'},400)
  const r=await db.query('SELECT agenzia.completa_promemoria($1,$2,$3) AS ok',[b.id,b.revisione,b.completato])
  return r.rows[0]?.ok?json({ok:true}):json({error:'Promemoria già aggiornato o non disponibile. Aggiorna l’elenco.'},409)
 }
 const f=filtri.safeParse(Object.fromEntries(url.searchParams)).data
 if(!f)return json({error:'Filtri non validi.'},400)
 const agenzia=f.vista==='agenzia'
 if(agenzia&&!(await db.query('SELECT agenzia.amministratore() AS admin')).rows[0]?.admin)return json({error:'Accesso negato.'},403)
 const condizioni=`FROM agenzia.promemoria p JOIN agenzia.mandanti_correnti() m ON m.id=p.mandante_id
  WHERE p.agenzia_id=$1 AND ${agenzia?'$2::uuid IS NOT NULL':f.vista==='ricevuti'?'p.destinatario_id=$2':'p.utente_id=$2'}
  AND ($3::uuid IS NULL OR p.mandante_id=$3)
  AND ($4='' OR strpos(lower(p.testo||' '||coalesce(p.dettagli->>'destinatario','')||' '||m.nome),lower($4))>0)`
 const params=[user.agenzia_id,user.utente_id,f.mandante??null,f.q]
 const conteggi=(await db.query(`SELECT count(*)::int AS tutti,count(*) FILTER(WHERE p.completato_il IS NULL)::int AS aperti
  ${condizioni}`,params)).rows[0]
 const dati=(await db.query(`SELECT p.id,p.istante,p.stato,p.revisione,p.completato_il,p.dettagli,m.nome AS mandante,
  p.destinatario_id=$2 AS mio,p.utente_id=$2 AS autore,
  CASE WHEN p.dettagli IS NULL THEN p.testo END AS precedente
  ${condizioni} AND ($5='tutti' OR (p.completato_il IS NULL)=($5='aperti'))
  ORDER BY p.istante DESC,p.id LIMIT 25 OFFSET $6`,[...params,f.stato,f.offset])).rows
 return json({...conteggi,dati})
}
