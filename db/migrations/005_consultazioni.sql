BEGIN;
-- Consultazione mirata: nessun grant diretto sulle condizioni commerciali.
CREATE FUNCTION agenzia.consulta_listini(m uuid, art uuid, cli uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; a agenzia.articoli%ROWTYPE; risultato jsonb;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF NOT FOUND OR NOT agenzia.puo_leggere(i.agenzia_id,m,'articoli.leggi') THEN
  RAISE EXCEPTION 'Non autorizzato' USING ERRCODE='42501';
 END IF;
 IF cli IS NOT NULL AND NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi') THEN
  RAISE EXCEPTION 'Non autorizzato' USING ERRCODE='42501';
 END IF;
 SELECT * INTO a FROM agenzia.articoli WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=art;
 IF NOT FOUND THEN RAISE EXCEPTION 'Articolo non trovato' USING ERRCODE='P0002'; END IF;
 IF cli IS NOT NULL AND NOT EXISTS(SELECT 1 FROM agenzia.clienti_mandanti WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=cli) THEN
  RAISE EXCEPTION 'Cliente non trovato' USING ERRCODE='P0002';
 END IF;
 SELECT jsonb_build_object(
  'codice',a.codice,'descrizione',a.descrizione,'famiglia',a.famiglia,
  'listini',coalesce((SELECT jsonb_agg(jsonb_build_object('anno',l.anno,'prezzo',l.prezzo,'um',l.um) ORDER BY l.anno DESC)
   FROM agenzia.listini_annuali l WHERE l.agenzia_id=i.agenzia_id AND l.mandante_id=m AND l.articolo_id=art),'[]'::jsonb),
  'generali',(SELECT jsonb_build_object('sconto_riga',g.sconto_riga,'sconto_testata',g.sconto_testata)
   FROM agenzia.condizioni_generali g WHERE g.agenzia_id=i.agenzia_id AND g.mandante_id=m AND g.cliente_id=cli),
  'condizioni',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.tipo,x.dal DESC NULLS LAST,x.id)
   FROM (SELECT r.id,r.tipo,r.valore,r.dal,r.al,r.soglia,CASE WHEN r.articolo_id IS NULL THEN 'famiglia' ELSE 'articolo' END AS ambito
    FROM agenzia.condizioni_riga r WHERE r.agenzia_id=i.agenzia_id AND r.mandante_id=m
     AND (r.cliente_id=cli OR r.cliente_id IS NULL)
     AND (r.articolo_id=art OR (r.articolo_id IS NULL AND r.famiglia=a.famiglia))
    ORDER BY r.tipo,r.dal DESC NULLS LAST,r.id LIMIT 101) x),'[]'::jsonb)
 ) INTO risultato;
 RETURN risultato;
END $$;
REVOKE ALL ON FUNCTION agenzia.consulta_listini(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.consulta_listini(uuid,uuid,uuid) TO agenziapro_runtime;
COMMIT;
