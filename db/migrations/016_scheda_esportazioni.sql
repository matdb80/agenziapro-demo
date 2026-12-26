BEGIN;
-- Consultazione in sola lettura. NULL identifica l'ambito di tutto il mandante.
CREATE FUNCTION agenzia.scheda_articolo(m uuid, art uuid, cli uuid, inizio integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE
 i record; a agenzia.articoli%ROWTYPE; risultato jsonb;
 oggi date := (current_timestamp AT TIME ZONE 'Europe/Rome')::date;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT coalesce(
  agenzia.puo_leggere(i.agenzia_id,m,'articoli.leggi') AND
  agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi') AND
  agenzia.puo_leggere(i.agenzia_id,m,'ordini.leggi'),false)
 THEN RAISE EXCEPTION 'Accesso negato' USING ERRCODE='42501'; END IF;
 IF inizio IS NULL OR inizio<0 THEN RAISE EXCEPTION 'Pagina non valida' USING ERRCODE='22023'; END IF;
 SELECT * INTO a FROM agenzia.articoli WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=art;
 IF NOT FOUND THEN RAISE EXCEPTION 'Articolo non trovato' USING ERRCODE='P0002'; END IF;
 IF cli IS NOT NULL AND NOT EXISTS(SELECT FROM agenzia.clienti_mandanti
   WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=cli)
 THEN RAISE EXCEPTION 'Cliente non trovato' USING ERRCODE='P0002'; END IF;

 WITH regole AS (
  SELECT r.cliente_id,jsonb_agg(jsonb_build_object(
   'tipo',r.tipo,'valore',r.valore,'dal',r.dal,'al',r.al,'soglia',r.soglia,
   'ambito',CASE WHEN r.articolo_id IS NULL THEN 'Famiglia' ELSE 'Articolo' END
  ) ORDER BY r.articolo_id IS NULL,r.tipo,r.dal DESC,r.id) AS condizioni
  FROM agenzia.condizioni_riga r
  WHERE r.agenzia_id=i.agenzia_id AND r.mandante_id=m
   AND (cli IS NULL OR r.cliente_id IS NULL OR r.cliente_id=cli)
   AND (r.articolo_id=art OR (r.articolo_id IS NULL AND r.famiglia=a.famiglia))
   AND (r.dal IS NULL OR r.dal<=oggi) AND (r.al IS NULL OR r.al>=oggi)
  GROUP BY r.cliente_id
 ), clienti AS (
  SELECT c.codice_cliente AS codice,c.ragione_sociale AS nome,c.attivo,
   g.sconto_riga,g.sconto_testata,coalesce(s.fasce,'[]') AS fasce,
   coalesce(r.condizioni,'[]') AS condizioni,
   (r.condizioni IS NOT NULL OR coalesce(s.fasce,'[]') <> '[]'::jsonb) AS particolare
  FROM agenzia.clienti_mandanti c
  LEFT JOIN regole r ON r.cliente_id=c.id
  LEFT JOIN agenzia.scaglioni s ON s.agenzia_id=c.agenzia_id AND s.mandante_id=m AND s.cliente_id=c.id AND s.articolo_id=art
  LEFT JOIN agenzia.condizioni_generali g ON g.agenzia_id=c.agenzia_id AND g.mandante_id=m AND g.cliente_id=c.id
  WHERE c.agenzia_id=i.agenzia_id AND c.mandante_id=m
   AND (c.id=cli OR (cli IS NULL AND c.attivo AND (r.cliente_id IS NOT NULL
    OR coalesce(s.fasce,'[]') <> '[]'::jsonb OR g.sconto_riga>0 OR g.sconto_testata>0)))
 ), pagina AS (
  SELECT * FROM clienti ORDER BY particolare DESC,nome,codice LIMIT 25 OFFSET inizio
 )
 SELECT jsonb_build_object(
  'oggi',oggi,'codice',a.codice,'descrizione',a.descrizione,'famiglia',a.famiglia,
  'descrizione_famiglia',(SELECT f.descrizione FROM agenzia.famiglie_articoli f
    WHERE f.agenzia_id=i.agenzia_id AND f.mandante_id=m AND f.codice=a.famiglia),
  'listini',coalesce((SELECT jsonb_agg(jsonb_build_object('anno',l.anno,'prezzo',l.prezzo,'um',l.um) ORDER BY l.anno DESC)
    FROM agenzia.listini_annuali l WHERE l.agenzia_id=i.agenzia_id AND l.mandante_id=m AND l.articolo_id=art),'[]'),
  'promo',coalesce((SELECT condizioni FROM regole WHERE cliente_id IS NULL),'[]'),
  'totale',(SELECT count(*) FROM clienti),
  'clienti',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.particolare DESC,p.nome,p.codice) FROM pagina p),'[]')
 ) INTO risultato;
 RETURN risultato;
END $$;
REVOKE ALL ON FUNCTION agenzia.scheda_articolo(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.scheda_articolo(uuid,uuid,uuid,integer) TO agenziapro_runtime;

-- Un evento per file e ticket, senza modificare stato, revisione o avvisi.
CREATE TABLE agenzia.esportazioni_segnalazioni (
 segnalazione_id uuid NOT NULL REFERENCES agenzia.segnalazioni(id),
 esportazione_id uuid NOT NULL,
 PRIMARY KEY (segnalazione_id,esportazione_id)
);
ALTER TABLE agenzia.esportazioni_segnalazioni ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agenzia.esportazioni_segnalazioni FROM PUBLIC,agenziapro_runtime;
CREATE POLICY leggi_esportazioni ON agenzia.esportazioni_segnalazioni FOR SELECT TO agenziapro_runtime
 USING (EXISTS (SELECT FROM agenzia.segnalazioni s JOIN agenzia.gestori_segnalazioni g USING(agenzia_id)
   WHERE s.id=segnalazione_id AND s.annullata_il IS NULL));
CREATE POLICY registra_esportazioni ON agenzia.esportazioni_segnalazioni FOR INSERT TO agenziapro_runtime
 WITH CHECK (EXISTS (SELECT FROM agenzia.segnalazioni s JOIN agenzia.gestori_segnalazioni g USING(agenzia_id)
   WHERE s.id=segnalazione_id AND s.annullata_il IS NULL));
GRANT SELECT,INSERT ON agenzia.esportazioni_segnalazioni TO agenziapro_runtime;
COMMIT;
