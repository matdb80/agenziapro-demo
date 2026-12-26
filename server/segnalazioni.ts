import {z} from 'zod'
import type {ScopedQuery} from './api'
import {MAX_IMMAGINE,statiSegnalazione,tipiSegnalazione} from '../src/lib/segnalazioni'

const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}})
const fail=(error:string,status=400)=>json({error},status)
const immagine=z.string().max(410000).refine(s=>{
 const match=/^data:image\/(webp|jpeg|png);base64,/.exec(s)
 if(!match)return false
 const raw=s.slice(match[0].length),bytes=Buffer.from(raw,'base64')
 if(bytes.length<16||bytes.length>MAX_IMMAGINE||bytes.toString('base64')!==raw)return false
 switch(match[1]){
  case 'webp':return bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length
  case 'jpeg':return bytes.readUInt16BE(0)===0xffd8&&bytes.readUInt16BE(bytes.length-2)===0xffd9
  case 'png':return bytes.toString('hex',0,8)==='89504e470d0a1a0a'&&bytes.toString('ascii',12,16)==='IHDR'
  default:return false
 }
})
const stato=z.enum(Object.keys(statiSegnalazione))
const nuova=z.object({
 id:z.uuid(),mandante_id:z.uuid().nullable(),pagina:z.string().trim().min(1).max(160),cliente:z.string().trim().max(120),ordine:z.string().trim().max(160),
 tipo:z.enum(Object.keys(tipiSegnalazione)),criticita:z.enum(['normale','bloccante']),titolo:z.string().trim().min(1).max(150),
 descrizione:z.string().trim().min(1).max(5000),immagine:immagine.nullable()
}).strict()
const esportazione=z.object({id:z.uuid(),tickets:z.array(z.uuid()).min(1).max(5000)}).strict()
const modifica=z.object({id:z.uuid(),revisione:z.number().int().positive().max(2147483646),
 azione:z.union([stato,z.literal('cancella')])}).strict()

export async function segnalazioniApi(db:ScopedQuery,req:Request,url:URL,user:Record<string,unknown>){
 const {utente_id,agenzia_id,nome}=user
 if(req.method!=='GET'&&req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail('Formato non valido',415)
 if(req.method==='POST'&&!url.searchParams.has('esportazione')){
  const parsed=nuova.safeParse(await req.json().catch(()=>null))
  if(!parsed.success)return fail('Verifica i campi e il formato dello screenshot. Il limite è 300 KB.')
  const b=parsed.data
  const ditta=b.mandante_id?(await db.query('SELECT nome FROM agenzia.mandanti_correnti() WHERE id=$1',[b.mandante_id])).rows[0]:null
  if(b.mandante_id&&!ditta)return fail('Mandante non disponibile',403)
  const result=await db.query(`INSERT INTO agenzia.segnalazioni
    (id,agenzia_id,utente_id,autore,mandante_id,mandante,pagina,cliente,ordine,tipo,criticita,titolo,descrizione,immagine)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    ON CONFLICT(id) DO NOTHING RETURNING numero::text`,
   [b.id,agenzia_id,utente_id,nome,b.mandante_id,ditta?.nome??null,b.pagina,b.cliente,b.ordine,b.tipo,b.criticita,b.titolo,b.descrizione,b.immagine])
  if(result.rows.length)return json(result.rows[0],201)
  // Una richiesta ripetuta dopo un errore di rete non genera un altro ticket.
  const prior=await db.query(`SELECT numero::text FROM agenzia.segnalazioni WHERE id=$1 AND utente_id=$2 AND annullata_il IS NULL
    AND (titolo,descrizione,tipo,criticita,pagina,cliente,ordine)=($3,$4,$5,$6,$7,$8,$9)
    AND immagine IS NOT DISTINCT FROM $10::text AND mandante_id IS NOT DISTINCT FROM $11::uuid`,
    [b.id,utente_id,b.titolo,b.descrizione,b.tipo,b.criticita,b.pagina,b.cliente,b.ordine,b.immagine,b.mandante_id])
  return prior.rows.length?json(prior.rows[0]):fail('Verifica le tue segnalazioni prima di riprovare.',409)
 }
 const gestore=!!(await db.query('SELECT 1 FROM agenzia.gestori_segnalazioni WHERE agenzia_id=$1 AND utente_id=$2',[agenzia_id,utente_id])).rows.length
 if(req.method==='POST'){
  if(!gestore)return fail('Accesso negato',403)
  const parsed=esportazione.safeParse(await req.json().catch(()=>null))
  if(!parsed.success)return fail('Esportazione non valida')
  const {id,tickets}=parsed.data
  // Non registrare un lotto parziale se un ticket è stato annullato nel frattempo.
  const result=await db.query(`WITH inclusi AS (
    SELECT id FROM agenzia.segnalazioni WHERE agenzia_id=$1 AND id=ANY($2::uuid[]) AND annullata_il IS NULL
   ), inseriti AS (
    INSERT INTO agenzia.esportazioni_segnalazioni(segnalazione_id,esportazione_id)
    SELECT id,$3 FROM inclusi WHERE (SELECT count(*) FROM inclusi)=cardinality($2::uuid[])
    ON CONFLICT DO NOTHING RETURNING segnalazione_id
   ) SELECT count(*)::int AS totale FROM inclusi`,[agenzia_id,tickets,id])
  return result.rows[0].totale===tickets.length?json({registrata:true}):fail('Elenco non aggiornato',409)
 }
 if(req.method==='PUT'){
  if(!gestore)return fail('Accesso negato',403)
  const parsed=modifica.safeParse(await req.json().catch(()=>null))
  if(!parsed.success)return fail('Aggiornamento non valido')
  const {id,revisione,azione}=parsed.data
  const result=await db.query(`UPDATE agenzia.segnalazioni SET revisione=revisione+1,aggiornata_il=now(),gestore_id=$1,
     stato=CASE WHEN $2='cancella' THEN stato ELSE $2 END,
     annullata_il=CASE WHEN $2='cancella' THEN now() END
    WHERE id=$3 AND agenzia_id=$4 AND revisione=$5 AND annullata_il IS NULL RETURNING revisione`,
    [utente_id,azione,id,agenzia_id,revisione])
  return result.rows.length?json(result.rows[0]):fail('Segnalazione già modificata. Aggiorna il registro.',409)
 }
 const p=url.searchParams
 if(p.has('profilo'))return json({gestore})
 const registro=p.get('ambito')==='registro'
 if(registro&&!gestore)return fail('Accesso negato',403)
 const filtro=p.get('stato'),prima=p.get('prima'),id=p.get('id'),criticita=p.get('criticita')
 if((filtro&&!stato.safeParse(filtro).success)||(prima&&!/^\d{1,18}$/.test(prima))||(id&&!z.uuid().safeParse(id).success)||
    (criticita&&!['normale','bloccante'].includes(criticita)))return fail('Filtri non validi')
 if(id){
  const row=(await db.query(`SELECT immagine FROM agenzia.segnalazioni WHERE id=$1 AND agenzia_id=$2
    AND ($3::boolean OR utente_id=$4) AND annullata_il IS NULL`,[id,agenzia_id,registro,utente_id])).rows[0]
  return row?json(row):fail('Segnalazione non disponibile',404)
 }
 const result=await db.query(`SELECT id,numero::text AS numero,autore,creata_il,aggiornata_il,mandante_id,mandante,pagina,cliente,ordine,tipo,criticita,titolo,descrizione,
     immagine IS NOT NULL AS allegata,stato,revisione,avviso_inviato_il IS NOT NULL AS avvisata,
     CASE WHEN $2::boolean THEN (SELECT count(*)::int FROM agenzia.esportazioni_segnalazioni e WHERE e.segnalazione_id=s.id) END AS esportazioni
   FROM agenzia.segnalazioni s WHERE agenzia_id=$1 AND ($2::boolean OR utente_id=$3) AND annullata_il IS NULL
    AND ($4::text IS NULL OR stato=$4) AND ($5::bigint IS NULL OR s.numero<$5) AND ($6::text IS NULL OR criticita=$6)
   ORDER BY s.numero DESC LIMIT 26`,[agenzia_id,registro,utente_id,filtro||null,prima||null,criticita||null])
 return json({gestore,dati:result.rows.slice(0,25),altre:result.rows.length>25})
}
