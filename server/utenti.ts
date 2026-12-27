import {z} from 'zod'
import type {ScopedQuery} from './api'
import {profili,diritti,dipendenze,type Profilo} from '../src/lib/utenti'
const base=z.strictObject({
 nome:z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/),
 profilo:z.enum(Object.keys(profili) as Profilo[]),attivo:z.boolean(),
 accessi:z.record(z.uuid(),z.array(z.enum(diritti)).min(1).max(diritti.length).refine(
  ps=>new Set(ps).size===ps.length&&ps.every(p=>dipendenze[p].every(d=>ps.includes(d)))))
})
const crea=base.extend({email:z.email().max(254)})
const modifica=base.extend({id:z.uuid(),versione:z.int().positive()})
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
export async function gestioneUtenti(db:ScopedQuery,req:Request){
 if(!(await db.query('SELECT agenzia.amministratore() AS admin')).rows[0]?.admin)return json({error:'Accesso negato.'},403)
 if(req.method==='GET')return json((await db.query('SELECT agenzia.elenco_utenti() AS dati')).rows[0])
 if(!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Formato non valido.'},415)
 const d=(req.method==='POST'?crea:modifica).safeParse(await req.json().catch(()=>null)).data
 if(!d||(d.attivo&&!Object.keys(d.accessi).length))return json({error:'Controlla nome, email e abilitazioni per mandante.'},400)
 const r=await db.query('SELECT agenzia.salva_utente($1,$2,$3,$4,$5,$6,$7::jsonb) AS id',
  ['id'in d?d.id:null,'versione'in d?d.versione:null,d.nome,'email'in d?d.email:null,d.profilo,d.attivo,JSON.stringify(d.accessi)])
 return json(r.rows[0],req.method==='POST'?201:200)
}
