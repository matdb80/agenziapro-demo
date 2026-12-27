BEGIN;
-- La panoramica espone il solo logo delle ditte visibili, senza aprire la scheda amministrativa.
CREATE FUNCTION agenzia.logo_visibile(m uuid) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT d.logo FROM agenzia.mandanti d JOIN agenzia.mandanti_correnti() v ON v.id=d.id WHERE d.id=m
$$;
REVOKE ALL ON FUNCTION agenzia.logo_visibile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.logo_visibile(uuid) TO agenziapro_runtime;

-- F6: una lettura paginata per cliente, indipendente dalle righe della bozza.
-- Le regole di famiglia sono visibili su ogni codice interessato.
CREATE FUNCTION agenzia.condizioni_cliente(m uuid,c uuid,giorno date,ann integer,vista text,termine text,lim integer,inizio integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 WITH cliente AS MATERIALIZED (
  SELECT i.agenzia_id,k.codice_cliente,k.ragione_sociale,k.pagamento,k.porto,k.sopra_euro,
   coalesce(g.sconto_riga,0) sconto_riga,coalesce(g.sconto_testata,0) sconto_testata
  FROM agenzia.identita_corrente() i
  JOIN agenzia.clienti_mandanti k ON k.agenzia_id=i.agenzia_id AND k.mandante_id=m AND k.id=c AND k.attivo
  LEFT JOIN agenzia.condizioni_generali g ON g.agenzia_id=i.agenzia_id AND g.mandante_id=m AND g.cliente_id=c
  WHERE agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi') AND agenzia.puo_leggere(i.agenzia_id,m,'articoli.leggi')
   AND ann BETWEEN 2000 AND 2100 AND giorno IS NOT NULL AND vista IN ('dedicate','listino','promo')
   AND length(termine)<=100 AND lim BETWEEN 1 AND 100 AND inizio BETWEEN 0 AND 999999
 ), regole AS MATERIALIZED (
  SELECT r.id,r.articolo_id,r.famiglia,r.tipo,r.valore,r.soglia,r.dal,r.al,r.cliente_id IS NULL AS promo,h.nome campagna
  FROM cliente k JOIN agenzia.condizioni_riga r ON r.agenzia_id=k.agenzia_id AND r.mandante_id=m
  LEFT JOIN agenzia.campagne h ON h.id=r.campagna_id AND h.agenzia_id=r.agenzia_id AND h.mandante_id=m
  WHERE (r.cliente_id=c OR r.cliente_id IS NULL) AND (r.dal IS NULL OR r.dal<=giorno)
   AND (r.al IS NULL OR r.al>=giorno) AND (r.campagna_id IS NULL OR h.stato='attiva')
 ), articoli AS MATERIALIZED (
  SELECT a.id,a.codice,a.descrizione,a.famiglia,l.prezzo,l.um,
    round(l.prezzo*(100-k.sconto_riga)/100,3) AS base,coalesce(s.fasce,'[]'::jsonb) fasce
  FROM cliente k JOIN agenzia.articoli a ON a.agenzia_id=k.agenzia_id AND a.mandante_id=m
  LEFT JOIN agenzia.listini_annuali l ON l.agenzia_id=k.agenzia_id AND l.mandante_id=m AND l.articolo_id=a.id AND l.anno=ann
  LEFT JOIN agenzia.scaglioni s ON s.agenzia_id=k.agenzia_id AND s.mandante_id=m AND s.cliente_id=c AND s.articolo_id=a.id
  WHERE termine='' OR strpos(lower(a.codice),lower(termine))>0 OR strpos(lower(a.descrizione),lower(termine))>0
   OR strpos(lower(a.famiglia),lower(termine))>0 OR (replace(termine,'.','')<>'' AND
    strpos(lower(replace(a.codice,'.','')),lower(replace(termine,'.','')))>0)
 ), abbinate AS (
  SELECT a.id codice_id,r.* FROM regole r JOIN articoli a ON a.id=r.articolo_id
  UNION ALL
  SELECT a.id,r.* FROM regole r JOIN articoli a ON a.famiglia=r.famiglia WHERE r.articolo_id IS NULL
 ), per_codice AS (
  SELECT codice_id,bool_or(promo) promo,bool_or(NOT promo) dedicata,
   jsonb_agg(to_jsonb(x)-ARRAY['id','codice_id','articolo_id'] ORDER BY promo,tipo,soglia,id) regole
  FROM abbinate x GROUP BY codice_id
 ), elenco AS MATERIALIZED (
  SELECT a.*,coalesce(p.regole,'[]'::jsonb) regole FROM articoli a LEFT JOIN per_codice p ON p.codice_id=a.id
  WHERE vista='listino' OR (vista='dedicate' AND (p.dedicata OR jsonb_array_length(fasce)>0)) OR (vista='promo' AND p.promo)
 ), pagina AS (
  SELECT * FROM elenco ORDER BY codice,id LIMIT lim OFFSET inizio
 )
 SELECT jsonb_build_object('cliente',to_jsonb(k)-'agenzia_id','totale',(SELECT count(*) FROM elenco),
    'dati',coalesce((SELECT jsonb_agg(p ORDER BY p.codice,p.id) FROM pagina p),'[]'::jsonb)) FROM cliente k
$$;
REVOKE ALL ON FUNCTION agenzia.condizioni_cliente(uuid,uuid,date,integer,text,text,integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.condizioni_cliente(uuid,uuid,date,integer,text,text,integer,integer) TO agenziapro_runtime;
COMMIT;
