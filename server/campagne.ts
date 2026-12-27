import { z } from 'zod'
import type { ScopedQuery } from './api'
import { campagna, esiti } from '../src/lib/campagne'

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
const fail = (error: string, status = 400) => json({ error }, status)
const input = z.discriminatedUnion('azione', [
  z.object({ azione: z.literal('verifica'), dati: campagna }).strict(),
  z.object({ azione: z.literal('salva'), dati: campagna }).strict(),
  z.object({ azione: z.literal('contatto'), id: z.uuid(), cliente: z.uuid(), esito: z.enum(esiti) }).strict(),
])
export async function campagneApi(db: ScopedQuery, req: Request, url: URL, m: string, user: Record<string, unknown>) {
  const a = user.agenzia_id
  const perm = (
    await db.query(
      `SELECT agenzia.puo_leggere($1,$2,'clienti.leggi') AND agenzia.puo_leggere($1,$2,'articoli.leggi') AS leggi,
 agenzia.puo_leggere($1,$2,'ordini.leggi') AS ordini,agenzia.puo_leggere($1,$2,'clienti.scrivi') AS scrivi`,
      [a, m],
    )
  ).rows[0]
  if (!perm?.leggi) return fail('Accesso negato', 403)
  if (req.method === 'POST') {
    if (!perm.scrivi) return fail('Accesso negato', 403)
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return fail('Formato non valido', 415)
    const parsed = input.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return fail('Verifica nome, date, listino, provvigione e righe della campagna.')
    const p = parsed.data
    if (p.azione === 'contatto') {
      const r = await db.query(
        `INSERT INTO agenzia.contatti_promo(agenzia_id,mandante_id,campagna_id,cliente_id,utente_id,esito)
    SELECT $1,$2,h.id,c.id,$5,$6 FROM agenzia.campagne h JOIN agenzia.clienti_mandanti c
    ON c.agenzia_id=h.agenzia_id AND c.mandante_id=h.mandante_id AND c.id=$4 AND c.attivo
    WHERE h.agenzia_id=$1 AND h.mandante_id=$2 AND h.id=$3 RETURNING id`,
        [a, m, p.id, p.cliente, user.utente_id, p.esito],
      )
      return r.rows.length ? json({ ok: true }, 201) : fail('Verifica campagna e cliente.', 404)
    }
    return json(
      (
        await db.query('SELECT agenzia.verifica_campagna($1,$2::jsonb,$3) AS verifica', [
          m,
          JSON.stringify(p.dati),
          p.azione === 'salva',
        ])
      ).rows[0].verifica,
    )
  }
  if (url.searchParams.get('catalogo') === '1') {
    const anno =
      url.searchParams.get('anno') ??
      new Intl.DateTimeFormat('it-IT', {
        year: 'numeric',
        timeZone: 'Europe/Rome',
      }).format(new Date())
    if (!/^\d{4}$/.test(anno) || Number(anno) < 2000 || Number(anno) > 2100) return fail('Controlla l’anno di listino.')
    const catalogo = await db.query(
      'SELECT codice, descrizione, listino::float8 FROM agenzia.catalogo_promo($1,$2) ORDER BY codice',
      [m, Number(anno)],
    )
    return json({ anno: Number(anno), dati: catalogo.rows })
  }
  const id = url.searchParams.get('id')
  if (id !== null && !z.uuid().safeParse(id).success) return fail('Identificativo non valido')
  const rows = (
    await db.query(
      `SELECT h.id,h.revisione,h.nome,h.dal::text,h.al::text,h.stato,h.anno,h.provvigione::float8,
  h.documento,c.nome AS file,jsonb_array_length(h.righe) AS n ${id ? ',h.righe' : ''}
  FROM agenzia.campagne h LEFT JOIN agenzia.cartelle_documenti c ON c.agenzia_id=h.agenzia_id AND c.mandante_id=h.mandante_id AND c.documento_id=h.documento
  WHERE h.agenzia_id=$1 AND h.mandante_id=$2 AND ($3::uuid IS NULL OR h.id=$3) ORDER BY h.aggiornato_il DESC,h.id`,
      [a, m, id],
    )
  ).rows
  if (!id) return json({ dati: rows })
  if (!rows.length) return fail('Campagna non disponibile.', 404)
  if (url.searchParams.get('report') !== '1') return json(rows[0])
  if (!perm.ordini) return fail('Accesso negato', 403)
  // Articoli distinti: non moltiplicare il venduto per il numero di soglie.
  const args = [a, m, id]
  const base = `WITH h AS (SELECT * FROM agenzia.campagne WHERE agenzia_id=$1 AND mandante_id=$2 AND id=$3),
 prodotti AS (SELECT DISTINCT a.id,a.famiglia FROM h CROSS JOIN LATERAL jsonb_array_elements(h.righe) x
 JOIN agenzia.articoli a ON a.agenzia_id=$1 AND a.mandante_id=$2 AND a.codice=x->>'codice'),
 vendite AS (SELECT o.id ordine,o.data_ordine,o.cliente_mandante_id cliente,o.valuta,r.importo,art.id articolo,art.famiglia
 FROM agenzia.ordini o JOIN agenzia.righe_ordine r ON r.ordine_id=o.id
 JOIN agenzia.articoli art ON art.mandante_id=o.mandante_id AND art.agenzia_id=o.agenzia_id
 AND (art.id=r.articolo_id OR (r.articolo_id IS NULL AND art.codice=r.codice_snapshot))
 WHERE o.agenzia_id=$1 AND o.mandante_id=$2 AND o.stato IN ('inoltrato','storico_non_classificato')
 AND o.data_ordine<=(now() AT TIME ZONE 'Europe/Rome')::date)`
  const clienti = (
    await db.query(
      base +
        `, aff AS (
  SELECT cliente,count(DISTINCT articolo) FILTER (WHERE articolo IN (SELECT id FROM prodotti))::int AS diretti,
  count(DISTINCT articolo)::int AS affini,max(data_ordine)::text AS ultima FROM vendite
  WHERE data_ordine>=(now() AT TIME ZONE 'Europe/Rome')::date-interval '24 months'
   AND (articolo IN (SELECT id FROM prodotti) OR famiglia IN (SELECT famiglia FROM prodotti WHERE btrim(famiglia)<>''))
  GROUP BY cliente)
 SELECT c.id,c.codice_cliente codice,c.ragione_sociale nome,c.zona,coalesce(diretti,0) articoli,coalesce(affini,0) famiglia,ultima,
 (SELECT count(*)::int FROM agenzia.contatti_promo p WHERE p.campagna_id=$3 AND p.cliente_id=c.id) contatti,
 (SELECT count(*)::int FROM agenzia.invio_email e WHERE e.campagna_id=$3 AND e.cliente_id=c.id AND e.stato IN ('accettata','in_corso','incerto')) invii
 FROM agenzia.clienti_mandanti c LEFT JOIN aff ON aff.cliente=c.id
 WHERE c.agenzia_id=$1 AND c.mandante_id=$2 AND c.attivo ORDER BY articoli DESC,famiglia DESC,ultima DESC NULLS LAST,nome,c.id`,
      args,
    )
  ).rows
  const registro = (
    await db.query(
      `SELECT p.id,c.ragione_sociale cliente,p.esito,p.istante FROM agenzia.contatti_promo p JOIN agenzia.clienti_mandanti c ON p.cliente_id=c.id
 WHERE p.mandante_id=$2 AND p.agenzia_id=$1 AND p.campagna_id=$3
 UNION ALL SELECT id,cliente_nome,'Email · '||stato,istante FROM agenzia.invio_email WHERE mandante_id=$2 AND agenzia_id=$1 AND campagna_id=$3
 ORDER BY istante DESC LIMIT 200`,
      args,
    )
  ).rows
  const risultati = (
    await db.query(
      base +
        `, mov AS (
 SELECT v.*,v.data_ordine>=h.dal AS corrente FROM vendite v CROSS JOIN h
 WHERE v.articolo IN (SELECT id FROM prodotti) AND v.valuta='EUR' AND v.data_ordine BETWEEN h.dal-(h.al-h.dal+1) AND h.al),
 bozze AS (SELECT b.id, (x->>'importo')::numeric AS valore FROM agenzia.bozze_ordini b JOIN agenzia.revisioni_bozza r
  ON r.bozza_id=b.id AND b.revisione=r.revisione CROSS JOIN LATERAL jsonb_array_elements(r.calcolo->'righe') x
  WHERE b.agenzia_id=$1 AND b.mandante_id=$2 AND x#>>'{promo,id}'=$3::uuid::text AND x#>>'{promo,applicata}'='true'),
 tot AS (SELECT count(DISTINCT ordine) FILTER(WHERE corrente)::int ordini,count(DISTINCT cliente) FILTER(WHERE corrente)::int clienti,
 coalesce(sum(importo) FILTER(WHERE corrente),0) importo,coalesce(sum(importo) FILTER(WHERE NOT corrente),0) precedente FROM mov)
 SELECT ordini,clienti,round(importo,2)::float8 importo,round(precedente,2)::float8 precedente,round(importo*h.provvigione/100,2)::float8 stima,
 (SELECT count(DISTINCT id)::int FROM bozze) bozze,(SELECT coalesce(sum(valore),0)::float8 FROM bozze) valore_bozze,
 (SELECT count(*)::int FROM agenzia.invio_email WHERE campagna_id=$3 AND stato='accettata') inviate,
 (SELECT count(*)::int FROM agenzia.invio_email WHERE campagna_id=$3 AND stato='simulata') simulate
 FROM tot CROSS JOIN h`,
      args,
    )
  ).rows[0]
  return json({ clienti, registro, risultati })
}
