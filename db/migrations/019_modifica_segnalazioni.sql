BEGIN;
-- Le esportazioni sono visibili solo ai gestori. All'autore basta sapere
-- se può ancora correggere il proprio ticket.
CREATE FUNCTION agenzia.segnalazione_modificabile(k uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT EXISTS (
   SELECT FROM agenzia.segnalazioni s
   JOIN agenzia.identita_corrente() i ON i.agenzia_id=s.agenzia_id
   WHERE s.id=k AND s.annullata_il IS NULL AND s.stato='nuova'
    AND s.avviso_inviato_il IS NULL
    AND (s.avviso_preso_il IS NULL OR s.avviso_preso_il < now()-interval '30 minutes')
    AND (s.utente_id=i.utente_id OR EXISTS (
      SELECT FROM agenzia.gestori_segnalazioni g WHERE g.agenzia_id=i.agenzia_id AND g.utente_id=i.utente_id))
    AND NOT EXISTS (SELECT FROM agenzia.esportazioni_segnalazioni e WHERE e.segnalazione_id=s.id)
 )
$$;
CREATE FUNCTION agenzia.correggi_segnalazione(k uuid, rev integer, categoria text, priorita text,
 oggetto text, testo text, foto text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE nuova_rev integer;
BEGIN
 -- L'esportazione e la prenotazione dell'avviso bloccano la stessa riga.
 -- Ripetere la verifica dopo l'attesa, in una nuova istruzione.
 PERFORM s.id FROM agenzia.segnalazioni s
 WHERE s.id=k AND s.revisione=rev AND agenzia.segnalazione_modificabile(k) FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE agenzia.segnalazioni s SET tipo=categoria, criticita=priorita,
   titolo=btrim(oggetto), descrizione=btrim(testo), immagine=foto,
   revisione=s.revisione+1, aggiornata_il=now()
 WHERE s.id=k AND s.revisione=rev AND agenzia.segnalazione_modificabile(k)
 RETURNING s.revisione INTO nuova_rev;
 RETURN nuova_rev;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.segnalazione_modificabile(uuid), agenzia.correggi_segnalazione(uuid,integer,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.segnalazione_modificabile(uuid), agenzia.correggi_segnalazione(uuid,integer,text,text,text,text,text) TO agenziapro_runtime;
COMMIT;
