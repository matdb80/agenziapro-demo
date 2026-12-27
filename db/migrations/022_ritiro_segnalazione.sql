BEGIN;
-- Ritiro personale, senza assegnare all'autore i privilegi del gestore.
CREATE FUNCTION agenzia.ritira_segnalazione(k uuid, rev integer) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE nuova_rev integer;
BEGIN
 PERFORM s.id FROM agenzia.segnalazioni s
 JOIN agenzia.identita_corrente() i ON (i.agenzia_id,i.utente_id)=(s.agenzia_id,s.utente_id)
 WHERE s.id=k AND s.revisione=rev AND agenzia.segnalazione_modificabile(k)
 FOR UPDATE OF s;
 IF NOT FOUND THEN RETURN NULL; END IF;
 -- Dopo il lock, una seconda lettura intercetta anche un'esportazione che non cambia revisione.
 UPDATE agenzia.segnalazioni s SET annullata_il=now(),aggiornata_il=now(),revisione=s.revisione+1
 FROM agenzia.identita_corrente() i
 WHERE s.id=k AND s.revisione=rev AND (i.agenzia_id,i.utente_id)=(s.agenzia_id,s.utente_id)
   AND agenzia.segnalazione_modificabile(k)
 RETURNING s.revisione INTO nuova_rev;
 RETURN nuova_rev;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.ritira_segnalazione(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.ritira_segnalazione(uuid,integer) TO agenziapro_runtime;
COMMIT;
