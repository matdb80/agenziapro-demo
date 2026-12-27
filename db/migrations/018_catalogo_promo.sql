BEGIN;
-- Lettura in blocco del solo listino annuale selezionato. Nessun accesso
-- diretto alle tabelle dei prezzi o alle condizioni commerciali dei clienti.
CREATE FUNCTION agenzia.catalogo_promo(m uuid, ann integer)
RETURNS TABLE(codice text, descrizione text, listino numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, agenzia
AS $$
  WITH autorizzata AS MATERIALIZED (
    SELECT i.agenzia_id FROM agenzia.identita_corrente() i
    WHERE ann BETWEEN 2000 AND 2100
      AND agenzia.puo_leggere(i.agenzia_id,m,'articoli.leggi')
      AND agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
  )
  SELECT a.codice, a.descrizione, l.prezzo
  FROM autorizzata i
  JOIN agenzia.articoli a ON a.agenzia_id=i.agenzia_id AND a.mandante_id=m
  LEFT JOIN agenzia.listini_annuali l
    ON l.agenzia_id=a.agenzia_id AND l.mandante_id=a.mandante_id
    AND l.articolo_id=a.id AND l.anno=ann
$$;
REVOKE ALL ON FUNCTION agenzia.catalogo_promo(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.catalogo_promo(uuid,integer) TO agenziapro_runtime;
COMMIT;
