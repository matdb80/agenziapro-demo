import {createHash} from 'node:crypto'
import {z} from 'zod'
import {originePromemoria,type OriginePromemoria,type AnteprimaPromemoria} from '../src/lib/promemoria'
import type {ScopedQuery,WithIdentity} from './api'
import {canalePer,consegna,type Channel} from './mail'
import {dateIt} from '../src/lib/order-entry'

const invio=z.strictObject({
 id:z.uuid(),destinatario:z.uuid(),cliente:z.string().trim().min(1).max(400).regex(/^[^\r\n]+$/),
 note:z.string().trim().min(1).max(4000),versione:z.string().length(64),
 modalita:z.enum(['reale','simulata']),confermato:z.literal(true)
})
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const fail=(error:string,status=400)=>json({error},status)
const line=(s:unknown)=>String(s??'').replace(/\s+/g,' ').trim()
type Fonte={cliente:string;riferimenti:string[]}

// I dati visualizzati e quelli inviati provengono dalla stessa lettura con RLS.
async function leggi(db:ScopedQuery,m:string,o:OriginePromemoria):Promise<Fonte|null>{
 if(o.tipo==='articolo'){
  const r=(await db.query(`SELECT a.codice,a.descrizione,c.ragione_sociale AS cliente
   FROM agenzia.articoli a LEFT JOIN agenzia.clienti_mandanti c
    ON c.mandante_id=a.mandante_id AND c.id=$3
   WHERE a.mandante_id=$1 AND a.id=$2 AND ($3::uuid IS NULL OR c.id IS NOT NULL)`,
   [m,o.id,o.clienteId??null])).rows[0]
  return r?{cliente:line(r.cliente),riferimenti:['Articolo '+line(r.codice),line(r.descrizione)]}:null
 }
 const bozza=o.tipo==='bozza'
 const pos=bozza?o.posizione:null
 const r=bozza?(await db.query(`SELECT b.numero,b.cliente_nome AS cliente,b.riferimento,
   to_char(b.data_ordine,'DD/MM/YYYY') AS data,ord.numero AS originale,rev.dati->>'data_consegna' AS data_consegna,
   rev.calcolo->'righe'->($4::integer-1) AS riga
  FROM agenzia.bozze_ordini b JOIN agenzia.revisioni_bozza rev ON rev.bozza_id=b.id AND rev.revisione=b.revisione
  LEFT JOIN agenzia.ordini ord ON ord.id=b.id AND ord.mandante_id=b.mandante_id
  WHERE b.mandante_id=$1 AND b.id=$2 AND b.revisione=$3`,[m,o.id,o.revisione,pos??null])).rows[0]
 :(await db.query(`SELECT o.numero,to_char(o.data_ordine,'DD/MM/YYYY') AS data,c.ragione_sociale AS cliente,
   l.posizione,l.codice_snapshot AS codice,l.descrizione_snapshot AS descrizione,l.quantita,l.um
  FROM agenzia.ordini o JOIN agenzia.clienti_mandanti c ON c.id=o.cliente_mandante_id AND c.mandante_id=o.mandante_id
  LEFT JOIN agenzia.righe_ordine l ON l.ordine_id=o.id AND l.id=$3
  WHERE o.mandante_id=$1 AND o.id=$2 AND ($3::uuid IS NULL OR l.id IS NOT NULL)`,
  [m,o.tipo==='riga'?o.ordine:o.id,o.tipo==='riga'?o.id:null])).rows[0]
 if(!r)return null
 const riferimenti=[(bozza?'Bozza B-'+r.numero+' · rev. '+o.revisione:'Ordine '+line(r.numero))+' del '+r.data]
 if(r.originale)riferimenti.push('Ordine originale '+line(r.originale))
 if(r.riferimento)riferimenti.push('Rif. cliente '+line(r.riferimento))
 if(r.data_consegna)riferimenti.push('Consegna indicativa del '+dateIt(line(r.data_consegna)))
 if(pos||o.tipo==='riga'){
  const item=bozza?r.riga as Record<string,unknown>:r
  if(!item)return null
  riferimenti.push('Riga '+(pos??r.posizione)+' · Articolo '+line(item.codice),line(item.descrizione),
   'Quantità '+Number(item.quantita).toLocaleString('it-IT',{maximumFractionDigits:6})+' '+line(item.um))
 }
 return {cliente:line(r.cliente),riferimenti}
}

export async function promemoriaApi<C>(req:Request,url:URL,identity:C,session:WithIdentity<C>,transport:Channel|null){
 const {mandante:m,...params}=Object.fromEntries(url.searchParams)
 const src=originePromemoria.safeParse(params)
 if(!z.uuid().safeParse(m).success||!src.success)return fail('Riferimento non valido.')
 const origine=src.data,posting=req.method==='POST'
 if(posting&&!req.headers.get('content-type')?.startsWith('application/json'))return fail('Formato non valido.',415)
 const b=posting?invio.safeParse(await req.json().catch(()=>null)).data:null
 if(posting&&!b)return fail('Verifica cliente, destinatario, note e conferma.')
 const ready=await session(identity,async db=>{
  const permesso=origine.tipo==='articolo'?'articoli.leggi':'ordini.leggi'
  const user=(await db.query(`SELECT i.*,d.nome AS mandante FROM agenzia.identita_corrente() i,agenzia.mandanti_correnti() d
   WHERE d.id=$1 AND agenzia.puo_leggere(i.agenzia_id,d.id,$2) AND agenzia.puo_leggere(i.agenzia_id,d.id,'clienti.leggi')`,[m,permesso])).rows[0]
  if(!user)return fail('Accesso negato.',403)
  const fonte=await leggi(db,m,origine)
  if(!fonte)return fail('Riferimento non disponibile o bozza modificata. Riapri il documento.',409)
  const persone=(await db.query('SELECT * FROM agenzia.destinatari_promemoria($1,$2) ORDER BY nome,id',[m,permesso])).rows
   .filter(p=>z.email().max(254).safeParse(p.email).success)
  const channel=canalePer(transport,user.agenzia_id,m)
  const modalita=channel?'reale':'simulata'
  const mandante=line(user.mandante)
  const versione=createHash('sha256').update(JSON.stringify([m,mandante,origine,fonte,persone,user.utente_id])).digest('hex')
  if(!b)return json({mandante,...fonte,versione,modalita,destinatari:persone.map(p=>({
   id:String(p.id),nome:String(p.nome),personale:p.id===user.utente_id
  }))} satisfies AnteprimaPromemoria)
  const dest=persone.find(p=>p.id===b.destinatario)
  if(!dest)return fail('Destinatario non disponibile.',403)
  if(b.modalita!==modalita||b.versione!==versione)return fail('Dati cambiati. Riapri il promemoria prima di inviare.',409)
  const subject=['Promemoria',fonte.riferimenti[0],fonte.riferimenti.find(s=>s.startsWith('Riga ')),line(b.cliente)].filter(Boolean).join(' · ').slice(0,200)
  const text=['Promemoria da '+line(user.nome),'Mandante · '+mandante,'Cliente · '+b.cliente,'',...fonte.riferimenti,
   '','Cosa c’è da fare',b.note].join('\n')
  const dettagli={mittente:line(user.nome),destinatario:line(dest.nome),cliente:b.cliente,riferimenti:fonte.riferimenti,note:b.note}
  const result=await db.query(`INSERT INTO agenzia.promemoria
   (id,agenzia_id,mandante_id,utente_id,destinatario_id,origine,oggetto,testo,stato,dettagli)
   VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10::jsonb) ON CONFLICT(id) DO NOTHING RETURNING id`,
   [b.id,user.agenzia_id,m,user.utente_id,b.destinatario,JSON.stringify(origine),subject,text,channel?'in_corso':'simulata',JSON.stringify(dettagli)])
  if(!result.rows.length)return fail('Promemoria già registrato. Nessun nuovo invio.',409)
  if(!channel)return json({stato:'simulata'},201)
  return {id:b.id,channel,message:{to:String(dest.email),subject,text,attachments:[]}}
 },posting)
 if(ready instanceof Response)return ready
 return consegna(session,identity,ready,'promemoria')
}
