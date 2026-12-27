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

// Una valuta alla volta. Le testate restano separate dalle righe.
// La data di confronto è calcolata in PostgreSQL anche per il 29 febbraio.
const periodi=`WITH date_ref AS (
 SELECT $3::date AS al,date_trunc('year',$3::date)::date AS dal,
  ($3::date-interval '1 year')::date AS prima_al,(date_trunc('year',$3::date)-interval '1 year')::date AS prima_dal
), ord AS MATERIALIZED (
 SELECT o.id,o.cliente_mandante_id cliente,o.imponibile,o.data_ordine,o.stato,o.data_ordine>=d.dal attuale
 FROM agenzia.ordini o CROSS JOIN date_ref d
 WHERE o.agenzia_id=$1 AND o.mandante_id=$2 AND o.valuta=$4 AND ($5::uuid IS NULL OR o.cliente_mandante_id=$5) AND o.stato IN ('inoltrato','storico_non_classificato','da_inoltrare')
 AND (o.data_ordine BETWEEN d.dal AND d.al OR o.data_ordine BETWEEN d.prima_dal AND d.prima_al)
)`
// Le righe vengono raggruppate per ordine prima di calcolare conteggi e medie.
// Le posizioni importate possono iniziare da 2. Mancanze interne o somme
// inferiori alla testata indicano un dettaglio da verificare.
const completo=`count(r.posizione)>0 AND max(r.posizione)-min(r.posizione)+1=count(r.posizione)
 AND sum(r.importo)+0.01>=max(s.imponibile)`
const serie=`WITH storico AS MATERIALIZED (
 SELECT o.id,extract(year from o.data_ordine)::int anno,o.data_ordine,o.imponibile
 FROM agenzia.ordini o WHERE o.agenzia_id=$1 AND o.mandante_id=$2 AND o.valuta=$4 AND ($5::uuid IS NULL OR o.cliente_mandante_id=$5)
 AND o.stato IN ('inoltrato','storico_non_classificato','da_inoltrare') AND o.data_ordine<=$3::date
), anni AS (
 SELECT anno,($3::date-make_interval(years=>extract(year from $3::date)::int-anno))::date al FROM
 (SELECT DISTINCT anno FROM storico UNION SELECT extract(year from $3::date)::int UNION SELECT extract(year from $3::date)::int-1) a
), righe AS (
 SELECT r.ordine_id,(${completo}) valido,bool_or(NOT unita.pezzo) altri,sum(r.quantita) FILTER(WHERE unita.pezzo) pezzi,
 sum(r.importo) FILTER(WHERE unita.pezzo) importi
 FROM storico s JOIN agenzia.righe_ordine r ON r.ordine_id=s.id AND r.agenzia_id=$1 AND r.mandante_id=$2
 CROSS JOIN LATERAL (SELECT coalesce(upper(btrim(r.um)) IN ('EA','PZ','PZ.','PZZ','PCS','PC','PEZZO','PEZZI'),false) pezzo) unita
 GROUP BY r.ordine_id
)
SELECT a.anno,a.al::text,intero,count(s.id)::int numero,sum(s.imponibile) ordinato,
 round(avg(s.imponibile),2) medio,coalesce(bool_or(r.altri),false) altre_um,
 count(s.id)<>count(r.ordine_id) FILTER(WHERE r.valido) incomplete,
 CASE WHEN count(s.id)=count(r.ordine_id) FILTER(WHERE r.valido) THEN sum(r.pezzi) END pezzi,
 CASE WHEN count(s.id)=count(r.ordine_id) FILTER(WHERE r.valido) THEN round(sum(r.importi)/nullif(sum(r.pezzi),0),6) END unitario
FROM anni a CROSS JOIN (VALUES(false),(true)) tipo(intero)
LEFT JOIN storico s ON s.anno=a.anno AND (intero OR s.data_ordine<=a.al)
LEFT JOIN righe r ON r.ordine_id=s.id
WHERE NOT intero OR a.anno<extract(year from $3::date)
GROUP BY a.anno,a.al,intero ORDER BY a.anno DESC,intero`
const metriche=`count(*) FILTER(WHERE attuale)::int AS numero,
 sum(imponibile) FILTER(WHERE attuale) AS ordinato,
 count(*) FILTER(WHERE NOT attuale)::int AS numero_prec,
 sum(imponibile) FILTER(WHERE NOT attuale) AS precedente,
 max(data_ordine) FILTER(WHERE attuale)::text AS ultimo`
const ordinamenti={
 ordinato:'ordinato DESC NULLS LAST',cliente:'lower(ragione_sociale)',
 calo:'coalesce(ordinato,0)-coalesce(precedente,0)',ultimo:'ultimo DESC NULLS LAST',frequenza:'numero DESC NULLS LAST'
}
const filtri=z.object({
 cliente:z.uuid().optional(),
 al:z.iso.date().optional(),valuta:z.string().regex(/^[A-Z]{3}$/).default('EUR'),
 q:z.string().trim().max(100).default(''),ordine:z.enum(['ordinato','cliente','calo','ultimo','frequenza']).default('ordinato'),
 gruppo:z.enum(['tutti','attivi','fermi','calo']).default('tutti')
})
export async function indicatori(db:ScopedQuery,ag:unknown,m:string,params:URLSearchParams,limit:number,offset:number,clienti:boolean){
 const parse=filtri.safeParse(Object.fromEntries(params))
 if(!parse.success)return invalido()
 const {valuta,q,ordine,gruppo}=parse.data
 const info=(await db.query(`SELECT v.ordini,agenzia.puo_leggere($1,$2,'clienti.leggi') clienti,
 (current_timestamp AT TIME ZONE 'Europe/Rome')::date::text oggi FROM agenzia.mandanti_correnti() v WHERE v.id=$2`,[ag,m])).rows[0]
 if(!info||clienti&&(!info.clienti||!info.ordini))return negato()
 const oggi=String(info.oggi),al=clienti?parse.data.al??oggi:oggi
 if(al>oggi||al<'2000-01-01')return invalido()
 // La scheda PDF limita anche il confronto annuale e mensile al solo cliente.
 const cliente=parse.data.cliente??null
 if(cliente&&(!clienti||q||gruppo!=='tutti'||offset))return invalido()
 const values=[ag,m,al,valuta,cliente]
 const anni=info.ordini?(await db.query(serie,values)).rows:[]
 const riepilogo=(await db.query(periodi+`,
 tot AS (SELECT ${metriche},count(*) FILTER(WHERE stato='storico_non_classificato')::int AS archivio,
 count(*) FILTER(WHERE attuale AND stato='da_inoltrare')::int AS attesa,
 sum(imponibile) FILTER(WHERE attuale AND stato='da_inoltrare') AS valore_attesa,
 count(DISTINCT cliente) FILTER(WHERE attuale)::int AS attivi FROM ord)
 SELECT d.dal::text,d.prima_dal::text,d.prima_al::text,t.* FROM date_ref d CROSS JOIN tot t`,values)).rows[0]
 const valute=await db.query(`SELECT valuta FROM agenzia.ordini WHERE agenzia_id=$1 AND mandante_id=$2 AND stato<>'bozza'
 UNION SELECT 'EUR' ORDER BY 1`,[ag,m])
 const risultato={...riepilogo,oggi,al,valuta,valute:valute.rows.map(r=>r.valuta),ordini:info.ordini,anni}
 if(!clienti){
  const scheda=await db.query(`SELECT agenzia.logo_visibile($2) logo,
   (SELECT count(*)::int FROM agenzia.bozze_ordini WHERE agenzia_id=$1 AND mandante_id=$2) bozze`,[ag,m])
  return json({...risultato,...scheda.rows[0]})
 }
 const dettagli=await db.query(periodi+`,
 per_cliente AS (
  SELECT cliente,${metriche},round(avg(imponibile) FILTER(WHERE attuale),2) AS medio FROM ord GROUP BY cliente
 ), storico_cliente AS (
  SELECT h.cliente_mandante_id cliente,max(h.data_ordine)::text ultimo FROM agenzia.ordini h
  WHERE h.agenzia_id=$1 AND h.mandante_id=$2 AND h.valuta=$4 AND ($5::uuid IS NULL OR h.cliente_mandante_id=$5) AND h.data_ordine<=$3::date
    AND h.stato IN ('inoltrato','storico_non_classificato','da_inoltrare')
  GROUP BY h.cliente_mandante_id
 ), elenco AS MATERIALIZED (
  SELECT c.id,c.codice_cliente,c.ragione_sociale,c.provincia,o.numero,o.ordinato,o.precedente,h.ultimo,o.medio
  FROM agenzia.clienti_mandanti c LEFT JOIN storico_cliente h ON h.cliente=c.id
  LEFT JOIN per_cliente o ON o.cliente=c.id
  WHERE c.agenzia_id=$1 AND c.mandante_id=$2 AND ($5::uuid IS NULL OR c.id=$5)
  AND ($6='' OR strpos(lower(c.ragione_sociale),lower($6))>0 OR strpos(lower(c.codice_cliente),lower($6))>0)
  AND ($7='tutti' OR ($7='attivi' AND o.numero>0) OR ($7='fermi' AND o.numero_prec>0 AND o.numero=0)
       OR ($7='calo' AND o.precedente>coalesce(o.ordinato,0)))
 ), pagina AS MATERIALIZED (
  SELECT *,row_number() OVER (ORDER BY ${ordinamenti[ordine]},id) pos FROM elenco
  ORDER BY ${ordinamenti[ordine]},id LIMIT $8 OFFSET $9
 ), mancanti AS (
  SELECT s.cliente FROM pagina p JOIN ord s ON s.cliente=p.id AND s.attuale
  LEFT JOIN agenzia.righe_ordine r ON r.ordine_id=s.id AND r.agenzia_id=$1 AND r.mandante_id=$2
  GROUP BY s.cliente,s.id HAVING NOT (${completo})
 ), prezzi AS (
  SELECT o.cliente,r.um,round(sum(r.importo)/nullif(sum(r.quantita),0),6) prezzo
  FROM pagina p JOIN ord o ON o.cliente=p.id AND o.attuale
  JOIN agenzia.righe_ordine r ON r.ordine_id=o.id AND r.agenzia_id=$1 AND r.mandante_id=$2
  WHERE NOT EXISTS(SELECT FROM mancanti m WHERE m.cliente=o.cliente) GROUP BY o.cliente,r.um
 )
 -- Anche nel JSON preserviamo i decimali originali come nelle somme di periodo e mese.
 SELECT (SELECT count(*)::int FROM elenco) totale,coalesce(jsonb_agg(to_jsonb(p)||
  jsonb_build_object('ordinato',p.ordinato::text,'precedente',p.precedente::text,
   'incomplete',EXISTS(SELECT FROM mancanti m WHERE m.cliente=p.id),'prezzi',coalesce((SELECT jsonb_agg(jsonb_build_object('um',um,'prezzo',prezzo) ORDER BY um)
   FROM prezzi WHERE cliente=p.id),'[]'::jsonb)) ORDER BY pos),'[]'::jsonb) dati FROM pagina p`,[...values,q,gruppo,limit,offset])
 if(!cliente)return json({...risultato,...dettagli.rows[0]})
 if(dettagli.rows[0]?.totale!==1)return json({error:'Cliente non disponibile.'},404)
 const mesi=await db.query(periodi+`
 SELECT extract(month FROM data_ordine)::int mese,${metriche}
 FROM ord GROUP BY 1 ORDER BY 1`,values)
 return json({...risultato,...dettagli.rows[0],mesi:mesi.rows})
}
