import {z} from 'zod'
import type {ScopedQuery} from './api'

const chiave=z.object({id:z.uuid(),revisione:z.int().positive()}).strict()
const dati=z.object({nome:z.string().trim().max(100),url:z.string().trim().min(1).max(4096)}).strict()
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}})
const conflitto=()=>json({error:'Preferito modificato o non disponibile. Aggiorna la Panoramica.'},409)
const invalido=()=>json({error:'Inserisci un indirizzo HTTP o HTTPS valido senza credenziali.'},400)

export async function preferiti(db:ScopedQuery,req:Request,user:Record<string,unknown>){
 const owner=[user.agenzia_id,user.utente_id]
 const where='agenzia_id=$1 AND utente_id=$2'
 const campi='id,nome,url,revisione'
 if(req.method==='GET'){
  const r=await db.query(`SELECT ${campi} FROM agenzia.preferiti WHERE ${where} ORDER BY creato_il DESC,id`,owner)
  return json({dati:r.rows})
 }
 if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Formato non valido'},415)
 const body=await req.json().catch(()=>null)
 const del=chiave.extend({elimina:z.literal(true)}).safeParse(body)
 if(req.method==='PUT'&&del.success){
  const r=await db.query(`DELETE FROM agenzia.preferiti WHERE ${where} AND id=$3 AND revisione=$4 RETURNING id`,
   [...owner,del.data.id,del.data.revisione])
  return r.rows.length?json(r.rows[0]):conflitto()
 }
 const parsed=(req.method==='POST'?dati:dati.extend(chiave.shape)).safeParse(body)
 if(!parsed.success)return invalido()
 const input=parsed.data.url
 let link:URL
 try{
  if(/^[/?#]/.test(input)||input.includes('\\')||[...input].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127))return invalido()
  link=new URL(/^[a-z][a-z0-9+.-]*:/i.test(input)?input:'https://'+input)
  if(!['https:','http:'].includes(link.protocol)||link.username||link.password||!link.hostname||link.href.length>4096)return invalido()
 }catch{return invalido()}
 const args=[...owner,parsed.data.nome||link.hostname.slice(0,100),link.href]
 if(req.method==='POST'){
  const r=await db.query(`INSERT INTO agenzia.preferiti(agenzia_id,utente_id,nome,url) VALUES($1,$2,$3,$4) RETURNING ${campi}`,args)
  return json(r.rows[0],201)
 }
 const edit=chiave.strip().parse(parsed.data)
 const r=await db.query(`UPDATE agenzia.preferiti SET nome=$3,url=$4,revisione=revisione+1
  WHERE ${where} AND id=$5 AND revisione=$6 RETURNING ${campi}`,[...args,edit.id,edit.revisione])
 return r.rows.length?json(r.rows[0]):conflitto()
}
