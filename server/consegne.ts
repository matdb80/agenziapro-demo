import {z} from 'zod'
import type {ScopedQuery} from './api'
import {periodiConsegna} from '../src/lib/promemoria'

const filtri = z.strictObject({
  vista: z.literal('consegne'), periodo: z.enum(periodiConsegna).default('tutte'),
  mandante: z.uuid().optional(), q: z.string().trim().max(120).default(''),
  offset: z.coerce.number().int().min(0).max(999999).default(0),
})
const json = (v:unknown, status=200) => Response.json(v, {status, headers:{'Cache-Control':'no-store'}})

// Calendario di consultazione, indipendente dalle attività assegnate. Il join
// con la sola revisione corrente esclude date rimosse e versioni superate.
export async function consegne(db:ScopedQuery, url:URL, agenzia:unknown) {
  const f = filtri.safeParse(Object.fromEntries(url.searchParams)).data
  if (!f) return json({error:'Filtri delle consegne non validi.'}, 400)
  const r = await db.query(`WITH giorno AS (
    SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Rome')::date AS oggi
  ), abilitate AS MATERIALIZED (
    SELECT m.id, m.nome FROM agenzia.mandanti_correnti() m
    WHERE m.ordini AND agenzia.puo_leggere($1,m.id,'clienti.leggi')
      AND ($2::uuid IS NULL OR m.id=$2)
  ), elenco AS MATERIALIZED (
    SELECT b.id,b.numero,b.revisione,b.cliente_nome,b.riferimento,b.data_ordine,b.mandante_id,
      m.nome AS mandante,o.numero AS originale,r.dati->>'data_consegna' AS data_consegna,
      CASE WHEN r.dati->>'data_consegna'<g.oggi::text THEN 'passate'
           WHEN r.dati->>'data_consegna'=g.oggi::text THEN 'oggi'
           WHEN r.dati->>'data_consegna'<=(g.oggi+7)::text THEN 'prossime'
           ELSE 'future' END AS periodo
    FROM agenzia.bozze_ordini b JOIN abilitate m ON m.id=b.mandante_id
    JOIN agenzia.revisioni_bozza r ON r.bozza_id=b.id AND r.revisione=b.revisione
      AND r.mandante_id=b.mandante_id AND r.agenzia_id=b.agenzia_id
    LEFT JOIN agenzia.ordini o ON o.id=b.id AND o.agenzia_id=b.agenzia_id AND o.mandante_id=b.mandante_id
    CROSS JOIN giorno g
    WHERE b.agenzia_id=$1 AND nullif(r.dati->>'data_consegna','') IS NOT NULL
      AND ($3='' OR strpos(lower(concat_ws(' ',b.cliente_nome,b.riferimento,'B-'||b.numero,
        o.numero,m.nome,r.calcolo->'cliente'->>'codice')),lower($3))>0)
  ), pagina AS (
    SELECT *,row_number() OVER (ORDER BY data_consegna,id) AS pos FROM elenco
    WHERE $4='tutte' OR periodo=$4 ORDER BY data_consegna,id LIMIT 25 OFFSET $5
  )
  SELECT EXISTS(SELECT FROM abilitate) AS autorizzato,(SELECT oggi::text FROM giorno) AS data_oggi,
    count(*)::int AS tutte,count(*) FILTER(WHERE periodo='passate')::int AS passate,
    count(*) FILTER(WHERE periodo='oggi')::int AS oggi,count(*) FILTER(WHERE periodo='prossime')::int AS prossime,
    count(*) FILTER(WHERE periodo='future')::int AS future,
    coalesce((SELECT jsonb_agg(to_jsonb(p)-'pos' ORDER BY pos) FROM pagina p),'[]'::jsonb) AS dati
  FROM elenco`, [agenzia, f.mandante??null, f.q, f.periodo, f.offset])
  const {autorizzato,...dati} = r.rows[0]
  return autorizzato ? json(dati) : json({error:'Accesso negato.'},403)
}
