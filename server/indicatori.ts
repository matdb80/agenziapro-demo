import {z} from 'zod'
import type {ScopedQuery} from './api'

const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})
const negato=()=>json({error:'Accesso negato'},403)
const invalido=()=>json({error:'Verifica i parametri di consultazione.'},400)
const condizioni=z.object({
 cliente:z.uuid(),data:z.iso.date(),anno:z.coerce.number().int().min(2000).max(2100),
 vista:z.enum(['dedicate','listino','promo']).default('dedicate'),q:z.string().trim().max(100).default('')
})
export async function consultaCondizioni(db:ScopedQuery,ag:unknown,m:string,params:URLSearchParams,limit:number,offset:number){
 const parsed=condizioni.safeParse(Object.fromEntries(params))
 if(!parsed.success)return invalido()
 const {cliente,data,anno,vista,q}=parsed.data
 const permessi=await db.query("SELECT agenzia.puo_leggere($1,$2,'clienti.leggi') AND agenzia.puo_leggere($1,$2,'articoli.leggi') AS ok",[ag,m])
 if(!permessi.rows[0]?.ok)return negato()
 const r=await db.query('SELECT agenzia.condizioni_cliente($1,$2,$3,$4,$5,$6,$7,$8) AS dati',[m,cliente,data,anno,vista,q,limit,offset])
 return r.rows[0]?.dati?json(r.rows[0].dati):json({error:'Cliente non disponibile o non attivo.'},404)
}

// Una valuta alla volta. Le testate restano separate dalle righe e dalle fatture.
// La data di confronto è calcolata in PostgreSQL anche per il 29 febbraio.
const periodi=`WITH date_ref AS (
 SELECT $3::date AS al,date_trunc('year',$3::date)::date AS dal,
  ($3::date-interval '1 year')::date AS prima_al,(date_trunc('year',$3::date)-interval '1 year')::date AS prima_dal
), ord AS MATERIALIZED (
 SELECT o.id,o.cliente_mandante_id cliente,o.imponibile,o.data_ordine,o.stato,o.data_ordine>=d.dal attuale
 FROM agenzia.ordini o CROSS JOIN date_ref d
 WHERE o.agenzia_id=$1 AND o.mandante_id=$2 AND o.valuta=$4 AND o.stato IN ('inoltrato','storico_non_classificato','da_inoltrare')
 AND (o.data_ordine BETWEEN d.dal AND d.al OR o.data_ordine BETWEEN d.prima_dal AND d.prima_al)
), doc AS MATERIALIZED (
 SELECT f.cliente_mandante_id cliente,f.data_documento>=d.dal attuale,
 CASE WHEN f.verificato AND f.natura='fattura' THEN f.imponibile
      WHEN f.verificato AND f.natura='nota_credito' THEN -abs(f.imponibile) END netto
 FROM agenzia.documenti_fatturazione f CROSS JOIN date_ref d
 WHERE f.agenzia_id=$1 AND f.mandante_id=$2 AND f.valuta=$4 AND f.data_documento BETWEEN d.prima_dal AND d.al
)`
const metriche=`count(*) FILTER(WHERE attuale)::int AS numero,
 sum(imponibile) FILTER(WHERE attuale) AS ordinato,
 count(*) FILTER(WHERE NOT attuale)::int AS numero_prec,
 sum(imponibile) FILTER(WHERE NOT attuale) AS precedente,
 max(data_ordine) FILTER(WHERE attuale)::text AS ultimo`
const ordinamenti={
 ordinato:'ordinato DESC NULLS LAST',cliente:'lower(ragione_sociale)',fatturato:'fatturato DESC NULLS LAST',
 calo:'coalesce(ordinato,0)-coalesce(precedente,0)',ultimo:'ultimo DESC NULLS LAST',frequenza:'numero DESC NULLS LAST'
}
const filtri=z.object({
 al:z.iso.date().optional(),valuta:z.string().regex(/^[A-Z]{3}$/).default('EUR'),
 q:z.string().trim().max(100).default(''),ordine:z.enum(['ordinato','cliente','fatturato','calo','ultimo','frequenza']).default('ordinato'),
 gruppo:z.enum(['tutti','attivi','fermi','calo']).default('tutti')
})
export async function indicatori(db:ScopedQuery,ag:unknown,m:string,params:URLSearchParams,limit:number,offset:number,clienti:boolean){
 const parse=filtri.safeParse(Object.fromEntries(params))
 if(!parse.success)return invalido()
 const {valuta,q,ordine,gruppo}=parse.data
 const info=(await db.query(`SELECT v.ordini,v.fatture,agenzia.puo_leggere($1,$2,'clienti.leggi') clienti,
 (current_timestamp AT TIME ZONE 'Europe/Rome')::date::text oggi FROM agenzia.mandanti_correnti() v WHERE v.id=$2`,[ag,m])).rows[0]
 if(!info||clienti&&(!info.clienti||(!info.ordini&&!info.fatture)))return negato()
 const oggi=String(info.oggi),al=clienti?parse.data.al??oggi:oggi
 if(al>oggi||al<'2000-01-01')return invalido()
 const values=[ag,m,al,valuta]
 // Le policy di lettura sui documenti filtrano ogni fonte anche per i profili con un solo permesso.
 const riepilogo=(await db.query(periodi+`,
 tot AS (SELECT ${metriche},count(*) FILTER(WHERE stato='storico_non_classificato')::int AS archivio,
 count(DISTINCT cliente) FILTER(WHERE attuale)::int AS attivi FROM ord),
 fat AS (SELECT sum(netto) FILTER(WHERE attuale) fatturato,sum(netto) FILTER(WHERE NOT attuale) fatturato_prec,
 count(*) FILTER(WHERE netto IS NULL)::int da_verificare FROM doc)
 SELECT d.dal::text,d.prima_dal::text,d.prima_al::text,t.*,f.* FROM date_ref d CROSS JOIN tot t CROSS JOIN fat f`,values)).rows[0]
 const valute=await db.query(`SELECT valuta FROM agenzia.ordini WHERE agenzia_id=$1 AND mandante_id=$2 AND stato<>'bozza'
 UNION SELECT valuta FROM agenzia.documenti_fatturazione WHERE agenzia_id=$1 AND mandante_id=$2 UNION SELECT 'EUR' ORDER BY 1`,[ag,m])
 const risultato={...riepilogo,oggi,al,valuta,valute:valute.rows.map(r=>r.valuta),ordini:info.ordini,fatture:info.fatture}
 if(!clienti){
  const scheda=await db.query(`SELECT agenzia.logo_visibile($2) logo,
   (SELECT count(*)::int FROM agenzia.bozze_ordini WHERE agenzia_id=$1 AND mandante_id=$2) bozze`,[ag,m])
  return json({...risultato,...scheda.rows[0]})
 }
 const dettagli=await db.query(periodi+`,
 per_cliente AS (
  SELECT cliente,${metriche},round(avg(imponibile) FILTER(WHERE attuale),2) AS medio FROM ord GROUP BY cliente
 ), fatt AS (SELECT cliente,sum(netto) FILTER(WHERE attuale) fatturato FROM doc GROUP BY cliente),
 elenco AS MATERIALIZED (
  SELECT c.id,c.codice_cliente,c.ragione_sociale,c.provincia,o.numero,o.ordinato,o.precedente,o.ultimo,o.medio,f.fatturato
  FROM agenzia.clienti_mandanti c
  LEFT JOIN per_cliente o ON o.cliente=c.id LEFT JOIN fatt f ON f.cliente=c.id
  WHERE c.agenzia_id=$1 AND c.mandante_id=$2
  AND ($5='' OR strpos(lower(c.ragione_sociale),lower($5))>0 OR strpos(lower(c.codice_cliente),lower($5))>0)
  AND ($6='tutti' OR ($6='attivi' AND o.numero>0) OR ($6='fermi' AND o.numero_prec>0 AND o.numero=0)
       OR ($6='calo' AND o.precedente>coalesce(o.ordinato,0)))
 ), pagina AS MATERIALIZED (
  SELECT *,row_number() OVER (ORDER BY ${ordinamenti[ordine]},id) pos FROM elenco
  ORDER BY ${ordinamenti[ordine]},id LIMIT $7 OFFSET $8
 ), prezzi AS (
  SELECT o.cliente,r.um,round(sum(r.importo)/nullif(sum(r.quantita),0),6) prezzo
  FROM pagina p JOIN ord o ON o.cliente=p.id AND o.attuale
  JOIN agenzia.righe_ordine r ON r.ordine_id=o.id AND r.agenzia_id=$1 AND r.mandante_id=$2
  GROUP BY o.cliente,r.um
 )
 SELECT (SELECT count(*)::int FROM elenco) totale,coalesce(jsonb_agg(to_jsonb(p)||
  jsonb_build_object('prezzi',coalesce((SELECT jsonb_agg(jsonb_build_object('um',um,'prezzo',prezzo) ORDER BY um)
   FROM prezzi WHERE cliente=p.id),'[]'::jsonb)) ORDER BY pos),'[]'::jsonb) dati FROM pagina p`,[...values,q,gruppo,limit,offset])
 return json({...risultato,...dettagli.rows[0]})
}
