import { z } from 'zod'
import type { ScopedQuery } from './api'

const filtri = z
  .object({
    articolo: z.uuid(),
    cliente: z.uuid().nullable(),
    dal: z.iso.date().nullable(),
    al: z.iso.date().nullable(),
    vista: z.enum(['vendite', 'inseriti', 'bozze']),
  })
  .refine((f) => !!f.dal === !!f.al && (!f.dal || !f.al || f.dal <= f.al))
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

// Gli aggregati sono calcolati prima della paginazione. Le bozze salvate
// provengono solo dall'ultima revisione e non entrano mai nelle vendite.
export async function movimentiArticolo(
  db: ScopedQuery,
  agenzia: unknown,
  m: string,
  p: URLSearchParams,
  offset: number,
  limit: number,
) {
  const parsed = filtri.safeParse({
    articolo: p.get('articolo'),
    cliente: p.get('cliente'),
    dal: p.get('dal'),
    al: p.get('al'),
    vista: p.get('vista') ?? 'vendite',
  })
  if (!parsed.success) return json({ error: 'Controlla articolo, cliente e intervallo di date.' }, 400)
  const f = parsed.data
  const r = await db.query(
    `SELECT agenzia.puo_leggere($1,$2,'articoli.leggi') AND agenzia.puo_leggere($1,$2,'clienti.leggi')
   AND agenzia.puo_leggere($1,$2,'ordini.leggi') AS abilitato,
   to_char(coalesce($3::date,(oggi-interval '24 months')::date),'YYYY-MM-DD') AS dal,
   to_char(coalesce($4::date,oggi),'YYYY-MM-DD') AS al
   FROM (SELECT (current_timestamp AT TIME ZONE 'Europe/Rome')::date oggi) AS periodo`,
    [agenzia, m, f.dal, f.al],
  )
  const { abilitato, dal, al } = r.rows[0]
  if (!abilitato) return json({ error: 'Consultazione commerciale non abilitata.' }, 403)
  const articolo = (
    await db.query('SELECT codice FROM agenzia.articoli WHERE agenzia_id=$1 AND mandante_id=$2 AND id=$3', [
      agenzia,
      m,
      f.articolo,
    ])
  ).rows[0]
  if (!articolo) return json({ error: 'Articolo non disponibile.' }, 404)
  const result = await db.query(
    `WITH originali AS (
  SELECT o.id,o.numero,o.data_ordine,o.stato,o.valuta::text AS valuta,c.id AS cliente,c.codice_cliente,c.ragione_sociale,
   r.posizione,r.quantita,r.um,r.listino_unitario,r.netto_unitario,r.importo,r.sconti_sequenza,NULL::text AS condizione,
   CASE WHEN o.stato IN ('inoltrato','storico_non_classificato') THEN 'vendite' ELSE 'inseriti' END AS vista
  FROM agenzia.righe_ordine r JOIN agenzia.ordini o ON o.id=r.ordine_id AND o.mandante_id=r.mandante_id AND o.agenzia_id=r.agenzia_id
  JOIN agenzia.clienti_mandanti c ON c.id=o.cliente_mandante_id AND c.mandante_id=o.mandante_id AND c.agenzia_id=o.agenzia_id
  WHERE r.agenzia_id=$1 AND r.mandante_id=$2 AND (r.articolo_id=$3 OR (r.articolo_id IS NULL AND r.codice_snapshot=$4))
   AND ($5::uuid IS NULL OR c.id=$5) AND o.data_ordine BETWEEN $6::date AND $7::date
 ), movimenti AS (
  SELECT * FROM originali
  UNION ALL
  SELECT b.id,'B-'||b.numero,b.data_ordine,'bozza_salvata','EUR',c.id,c.codice_cliente,c.ragione_sociale,
   x.pos,(x.riga->>'quantita')::numeric,x.riga->>'um',(x.riga->>'listino')::numeric,(x.riga->>'netto')::numeric,
   (x.riga->>'importo')::numeric,'{}'::numeric[],x.riga->>'sconto','bozze'
  FROM agenzia.bozze_ordini b JOIN agenzia.revisioni_bozza v ON v.bozza_id=b.id AND v.revisione=b.revisione
  JOIN agenzia.clienti_mandanti c ON c.id=(v.dati->>'cliente_id')::uuid AND c.agenzia_id=b.agenzia_id AND c.mandante_id=b.mandante_id
  CROSS JOIN LATERAL jsonb_array_elements(v.calcolo->'righe') WITH ORDINALITY AS x(riga,pos)
  WHERE b.agenzia_id=$1 AND b.mandante_id=$2 AND x.riga->>'articolo_id'=($3::uuid)::text
   AND ($5::uuid IS NULL OR c.id=$5) AND b.data_ordine BETWEEN $6::date AND $7::date
 ), selezione AS (SELECT * FROM movimenti WHERE vista=$8),
 totali AS (
  SELECT valuta,um,sum(quantita) quantita,sum(importo) importo
  FROM selezione GROUP BY valuta,um
 ), pagina AS (
  SELECT numero,to_char(data_ordine,'YYYY-MM-DD') AS data,stato,valuta,codice_cliente,ragione_sociale,
   quantita,um,listino_unitario,netto_unitario,importo,sconti_sequenza,condizione,
   row_number() OVER (ORDER BY data_ordine DESC,id,posizione) AS indice
  FROM selezione ORDER BY data_ordine DESC,id,posizione LIMIT $9 OFFSET $10
 )
 SELECT count(*)::int AS righe,count(DISTINCT id)::int AS documenti,count(DISTINCT cliente)::int AS clienti,
  count(DISTINCT id) FILTER (WHERE stato='storico_non_classificato')::int AS da_verificare,
  (SELECT coalesce(jsonb_object_agg(vista,n),'{}') FROM (SELECT vista,count(DISTINCT id) n FROM movimenti GROUP BY vista) v) AS conteggi,
  (SELECT coalesce(jsonb_agg(t ORDER BY t.valuta,t.um),'[]') FROM totali t) AS totali,
  (SELECT coalesce(jsonb_agg(p ORDER BY p.indice),'[]') FROM pagina p) AS dati FROM selezione`,
    [agenzia, m, f.articolo, articolo.codice, f.cliente, dal, al, f.vista, limit, offset],
  )
  return json({ dal, al, ...result.rows[0] })
}
