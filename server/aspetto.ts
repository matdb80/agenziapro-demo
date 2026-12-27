import {z} from 'zod'
import {istituzionale,temi} from '../src/lib/aspetto'
import type {ScopedQuery} from './api'

const preferenza = z.object({
  tema:z.enum([...temi,'auto']), movimento:z.boolean(), versione:z.int().min(0).max(2147483646)
}).strict()
const risposta = (body:unknown,status=200) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}})

export async function aspettoProfilo(db:ScopedQuery, req:Request, user:Record<string,unknown>) {
 const chiave = [user.agenzia_id,user.utente_id]
 if(req.method==='GET'){
   const r=await db.query('SELECT tema,movimento,versione FROM agenzia.aspetto_profilo WHERE agenzia_id=$1 AND utente_id=$2',chiave)
   return risposta(r.rows[0]??istituzionale)
 }
 if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return risposta({error:'Formato non valido.'},415)
 const dati=preferenza.safeParse(await req.json().catch(()=>null))
 if(!dati.success)return risposta({error:'Controlla le preferenze di aspetto.'},400)
 const {tema,movimento,versione}=dati.data
 const valori=[...chiave,tema,movimento]
 const result=versione===0
   ? await db.query(`INSERT INTO agenzia.aspetto_profilo(agenzia_id,utente_id,tema,movimento)
       VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING tema,movimento,versione`,valori)
   : await db.query(`UPDATE agenzia.aspetto_profilo SET tema=$3,movimento=$4,versione=versione+1
       WHERE agenzia_id=$1 AND utente_id=$2 AND versione=$5 RETURNING tema,movimento,versione`,[...valori,versione])
 return result.rows[0]?risposta(result.rows[0]):risposta({error:'Aspetto modificato su un altro dispositivo. Riapri il profilo per aggiornarlo.'},409)
}
