BEGIN;
ALTER TABLE agenzia.promemoria
 ADD COLUMN completato_il timestamptz,
 ADD COLUMN revisione integer NOT NULL DEFAULT 1 CHECK(revisione>0),
 ADD COLUMN dettagli jsonb;
CREATE INDEX promemoria_ricevuti ON agenzia.promemoria(agenzia_id,destinatario_id,istante DESC,id);
CREATE INDEX promemoria_inviati ON agenzia.promemoria(agenzia_id,utente_id,istante DESC,id);
-- Il mittente mantiene la registrazione della consegna. Al destinatario si
-- aggiunge solo la lettura, sempre limitata dalle abilitazioni correnti.
CREATE POLICY ricevi_promemoria ON agenzia.promemoria FOR SELECT TO agenziapro_runtime
 USING((agenzia_id,destinatario_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente())
  AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi')
  AND agenzia.puo_leggere(agenzia_id,mandante_id,
    CASE WHEN origine->>'tipo'='articolo' THEN 'articoli.leggi' ELSE 'ordini.leggi' END));

-- La chiusura dell'attività è distinta dall'esito della spedizione.
CREATE FUNCTION agenzia.completa_promemoria(p uuid,rev integer,chiudi boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
BEGIN
 UPDATE agenzia.promemoria AS t
 SET completato_il=CASE WHEN chiudi THEN now() END,revisione=t.revisione+1
 FROM agenzia.identita_corrente() i
 WHERE t.id=p AND t.revisione=rev AND t.agenzia_id=i.agenzia_id AND t.destinatario_id=i.utente_id
  AND (t.completato_il IS NULL)=chiudi
  AND agenzia.puo_leggere(i.agenzia_id,t.mandante_id,'clienti.leggi')
  AND agenzia.puo_leggere(i.agenzia_id,t.mandante_id,
    CASE WHEN t.origine->>'tipo'='articolo' THEN 'articoli.leggi' ELSE 'ordini.leggi' END);
 RETURN FOUND;
END
$$;
REVOKE ALL ON FUNCTION agenzia.completa_promemoria(uuid,integer,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.completa_promemoria(uuid,integer,boolean) TO agenziapro_runtime;
COMMIT;
