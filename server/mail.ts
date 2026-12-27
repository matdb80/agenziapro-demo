import {createHash} from 'node:crypto'
import {z} from 'zod'
import type {WithIdentity} from './api'
import type {BozzaSalvata} from '../src/lib/bozze'
import {pdfBozza} from '../src/lib/pdf-bozza'
export const fileSchema=z.object({filename:z.string().min(5).max(160).regex(/^[^/\\\r\n]+\.(pdf|xlsx|xls)$/i).refine(name=>![...name].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127)),content:z.string().min(4).max(14000000)}).strict()
const input=z.object({
 reinvioDi:z.uuid().optional(),id:z.uuid(),cliente:z.uuid(),destinatario:z.email().max(254),oggetto:z.string().trim().min(1).max(200).regex(/^[^\r\n]+$/),
 testo:z.string().trim().min(1).max(12000),ordine:z.object({id:z.uuid(),revisione:z.number().int().positive()}).strict().nullable(),
 allegati:z.array(fileSchema).max(8),
 campagna:z.uuid().optional(),revisionePromo:z.int().positive().optional(),confermato:z.literal(true),modalita:z.enum(['simulata','reale'])
}).strict()
type FileData={filename:string;content:string}
type Message={to:string;subject:string;text:string;attachments:FileData[]}
type Receipt={stato:'accettata'|'errore'|'incerto';ricevuta:string|null}
export type Channel={from:string;agency:string;mandante:string;send:(id:string,m:Message)=>Promise<Receipt>}
export function canalePer(transport:Channel|null,agency:unknown,mandante:unknown){
 return transport&&transport.agency===agency&&transport.mandante===mandante?transport:null
}
export function channelFromEnv(env:NodeJS.ProcessEnv):Channel|null{
 const {AP_EMAIL_MODE:mode,AP_EMAIL_FROM:from,AP_EMAIL_RESEND_KEY:key,AP_EMAIL_AGENCY:agency,AP_EMAIL_MANDANTE:mandante}=env
 if(mode!=='reale'||!key||!from||!z.email().safeParse(from).success||!agency||!mandante)return null
 return {from,agency,mandante,async send(id,m){
  const res=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':id},
   body:JSON.stringify({from,...m})})
  if(!res.ok)return {stato:res.status>=500||res.status===408?'incerto':'errore',ricevuta:null}
  const j=await res.json() as {id?:unknown}
  return typeof j.id==='string'?{stato:'accettata',ricevuta:j.id}:{stato:'incerto',ricevuta:null}
 }}
}
export function validFile(f:FileData){
 const b=Buffer.from(f.content,'base64'),ext=f.filename.split('.').pop()?.toLowerCase()
 if(b.toString('base64')!==f.content||b.length<8||b.length>10485760)return false
 if(ext==='pdf')return b.subarray(0,5).toString()==='%PDF-'&&b.subarray(-2048).includes('%%EOF')
 if(ext==='xls')return b.subarray(0,8).toString('hex')==='d0cf11e0a1b11ae1'&&(b.includes(Buffer.from('Workbook','utf16le'))||b.includes(Buffer.from('Book','utf16le')))
 return ext==='xlsx'&&b.readUInt32LE(0)===0x04034b50&&b.includes('xl/workbook.xml')&&b.includes('[Content_Types].xml')&&!b.includes('vbaProject.bin')
}
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const fail=(error:string,status=400)=>json({error},status)
export async function mailApi<C>(req:Request,url:URL,identity:C,session:WithIdentity<C>,transport:Channel|null){
 const m=url.searchParams.get('mandante'),client=url.searchParams.get('cliente'),offset=Number(url.searchParams.get('offset')??0)
 if(!z.uuid().safeParse(m).success||(client!==null&&!z.uuid().safeParse(client).success)||!Number.isInteger(offset)||offset<0||offset>999999)return fail('Parametri non validi')
 const posting=req.method==='POST'
 if(posting&&!req.headers.get('content-type')?.startsWith('application/json'))return fail('Formato non valido',415)
 const parsed=posting?input.safeParse(await req.json().catch(()=>null)):null
 if(parsed&&!parsed.success)return fail('Verifica indirizzo, oggetto, messaggio e allegati.')
 const b=parsed?.data
 if(b&&(b.ordine?b.allegati.length!==0:!b.allegati.length||b.allegati.reduce((n,f)=>n+Buffer.byteLength(f.content,'base64'),0)>10485760||!b.allegati.every(validFile)))return fail('Allega PDF, XLS o XLSX validi, massimo 8 file e 10 MB in totale.')
 const ready=await session(identity,async db=>{
  const user=(await db.query(`SELECT i.*,d.nome AS mandante,agenzia.puo_leggere(i.agenzia_id,d.id,'clienti.scrivi') AS scrivi,
   agenzia.puo_compilare_bozza(i.agenzia_id,d.id) AS bozze FROM agenzia.identita_corrente() i,agenzia.mandanti_correnti() d
   WHERE d.id=$1 AND agenzia.puo_leggere(i.agenzia_id,d.id,'clienti.leggi')`,[m])).rows[0]
  if(!user)return fail('Accesso negato',403)
  const channel=canalePer(transport,user.agenzia_id,m)
  const modalita=channel?'reale':'simulata',mittente=channel?.from??'Collaudo'
  if(!b){
   const rows=(await db.query(`SELECT id,cliente_nome,istante,operatore,mittente,destinatario,oggetto,testo,allegati,numero,revisione,stato FROM agenzia.invio_email
    WHERE mandante_id=$1 AND ($2::uuid IS NULL OR cliente_id=$2) ORDER BY istante DESC,id LIMIT 26 OFFSET $3`,[m,client,offset])).rows
   return json({modalita,mittente,dati:rows.slice(0,25),altre:rows.length>25})
  }
  if(modalita!==b.modalita)return fail('Modalità cambiata. Riapri la schermata.',409)
  if(!(b.ordine?user.bozze:user.scrivi))return fail('Accesso negato',403)
  const cliente=(await db.query('SELECT ragione_sociale FROM agenzia.clienti_mandanti WHERE mandante_id=$1 AND id=$2 AND attivo',[m,b.cliente])).rows[0]
  if(!cliente)return fail('Cliente non disponibile',404)
  if(b.campagna&&(b.ordine||!(await db.query(`SELECT id FROM agenzia.campagne WHERE mandante_id=$1 AND id=$2
   AND stato='attiva' AND revisione=$3 AND ($4 OR al>=(now() AT TIME ZONE 'Europe/Rome')::date)`,
   [m,b.campagna,b.revisionePromo??null,!channel])).rows.length))return fail('Campagna modificata o non disponibile. Riaprila prima di preparare un altro invio.',409)
  let numero=null
  const files=b.allegati
  if(b.ordine){
   const order=(await db.query(`SELECT o.id,o.numero,o.revisione,r.dati,r.calcolo FROM agenzia.bozze_ordini o JOIN agenzia.revisioni_bozza r ON r.bozza_id=o.id AND r.revisione=o.revisione
    WHERE o.id=$1 AND o.mandante_id=$2 AND o.revisione=$3 AND (r.dati->>'cliente_id')::uuid=$4`,[b.ordine.id,m,b.ordine.revisione,b.cliente])).rows[0] as unknown as BozzaSalvata
   if(!order||!order.calcolo.minime_rispettate)return fail('Revisione non corrente, cliente diverso o quantità minima non rispettata.',409)
   if(order.calcolo.imponibile<=0||order.calcolo.righe.some(r=>r.netto<=0))return fail('Bozza a valore nullo. Ricalcola e salva prima di inviare.',409)
   if(/conferma (?:del (?:vostro )?)?ordine/i.test(b.oggetto+' '+b.testo))return fail('Questa bozza è un riepilogo. Verifica oggetto e testo prima di inviare.',409)
   numero=order.numero
   const pdf=pdfBozza(order,String(user.mandante),true)
   files.push({filename:'Riepilogo-B-'+numero+'-rev-'+order.revisione+'.pdf',content:Buffer.from(pdf.output('arraybuffer')).toString('base64')})
  }
  const state=channel?'in_corso':'simulata'
  // Serializza per destinatario anche se due finestre generano UUID differenti.
  const target=b.destinatario.toLowerCase()
  const impronta=createHash('sha256').update(JSON.stringify(b.ordine??(b.campagna?
    [b.campagna,b.revisionePromo]:[b.oggetto,b.testo,files]))).digest('hex')
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[m+':'+target])
  const prior=(await db.query(`SELECT id,stato,istante FROM agenzia.invio_email
   WHERE mandante_id=$1 AND lower(destinatario)=$2
     AND (stato='simulata')=$3 AND stato<>'errore'
     AND (impronta=$4 OR (bozza_id=$5 AND revisione=$6)
       OR (impronta IS NULL AND campagna_id=$7))
   ORDER BY istante DESC,id LIMIT 1`,[m,target,!channel,impronta,b.ordine?.id??null,b.ordine?.revisione??null,b.campagna??null])).rows[0]
  if(prior&&(prior.stato==='in_corso'||b.reinvioDi!==prior.id||b.id===prior.id)){
   return json({error:'Invio già registrato. Controlla l’esito prima di ripetere.',precedente:prior},409)
  }
  if(b.reinvioDi&&!prior)return fail('Invio precedente non corrispondente. Ricontrolla i dati.',409)
  const result=await db.query(`INSERT INTO agenzia.invio_email(id,agenzia_id,mandante_id,cliente_id,utente_id,operatore,cliente_nome,mittente,destinatario,oggetto,testo,allegati,bozza_id,revisione,numero,stato,campagna_id,impronta,reinvio_di)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,$17,$18,$19) ON CONFLICT(id) DO NOTHING RETURNING id`,
   [b.id,user.agenzia_id,m,b.cliente,user.utente_id,user.nome,cliente.ragione_sociale,mittente,b.destinatario,b.oggetto,b.testo,JSON.stringify(files.map(f=>({nome:f.filename,byte:Buffer.byteLength(f.content,'base64')}))),b.ordine?.id??null,b.ordine?.revisione??null,numero,state,b.campagna??null,impronta,b.reinvioDi??null])
  if(!result.rows.length)return fail('Richiesta già registrata. Controlla il registro prima di riprovare.',409)
  if(!channel)return json({stato:state},201)
  return {id:b.id,channel,message:{to:b.destinatario,subject:b.oggetto,text:b.testo,attachments:files}}
 },posting)
 if(ready instanceof Response)return ready
 return consegna(session,identity,ready,'invio_email')
}
export async function consegna<C>(session:WithIdentity<C>,identity:C,ready:{id:string;channel:Channel;message:Message},registro:'invio_email'|'promemoria'){
 // Il registro è già persistito: nessuna transazione aperta durante la chiamata esterna.
 let receipt:Receipt
 try{receipt=await ready.channel.send(registro==='promemoria'?'promemoria-'+ready.id:ready.id,ready.message)}catch{receipt={stato:'incerto',ricevuta:null}}
 try{
  const result=await session(identity,db=>db.query('UPDATE agenzia.'+registro+' SET stato=$2,ricevuta=$3 WHERE id=$1 AND stato=\'in_corso\' RETURNING id',[ready.id,receipt.stato,receipt.ricevuta]),true)
  if(!result.rows.length)return json({stato:'incerto'})
 }catch{return json({stato:'incerto'})}
 return json({stato:receipt.stato},201)
}
