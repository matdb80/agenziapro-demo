BEGIN;
-- L'indirizzo rimane lato server. Nessun accesso diretto del ruolo runtime a Neon Auth.
CREATE FUNCTION agenzia.destinatari_promemoria(m uuid, permesso text)
RETURNS TABLE(id uuid,nome text,email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia
AS $$
BEGIN
 IF to_regclass('neon_auth."user"') IS NULL THEN RETURN; END IF;
 RETURN QUERY
 SELECT u.id,u.nome,n.email::text
 FROM agenzia.identita_corrente() i
 JOIN agenzia.utenti u ON u.agenzia_id=i.agenzia_id AND u.attivo
   AND u.issuer=current_setting('agenziapro.issuer',true)
 JOIN neon_auth."user" n ON n.id::text=u.subject AND n."emailVerified" AND NOT coalesce(n.banned,false)
 JOIN agenzia.abilitazioni p ON p.agenzia_id=u.agenzia_id AND p.utente_id=u.id AND p.mandante_id=m AND p.privilegio=permesso
 WHERE permesso IN ('ordini.leggi','articoli.leggi')
   AND agenzia.puo_leggere(i.agenzia_id,m,permesso)
   AND agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
   AND EXISTS(SELECT FROM agenzia.abilitazioni c WHERE c.utente_id=u.id AND c.mandante_id=m AND c.privilegio='clienti.leggi')
 ORDER BY u.nome,u.id;
END
$$;
REVOKE ALL ON FUNCTION agenzia.destinatari_promemoria(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.destinatari_promemoria(uuid,text) TO agenziapro_runtime;

-- I messaggi interni possono riferirsi a un cliente digitato a mano.
-- Le note restano separate dal registro commerciale condiviso.
CREATE TABLE agenzia.promemoria (
 id uuid PRIMARY KEY, agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL,
 utente_id uuid NOT NULL, destinatario_id uuid NOT NULL,
 origine jsonb NOT NULL, oggetto text NOT NULL, testo text NOT NULL,
 istante timestamptz NOT NULL DEFAULT now(),
 stato text NOT NULL CHECK(stato IN ('simulata','in_corso','accettata','errore','incerto')),
 ricevuta text,
 FOREIGN KEY(agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,destinatario_id) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id)
);
ALTER TABLE agenzia.promemoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.promemoria FORCE ROW LEVEL SECURITY;
CREATE POLICY miei_promemoria ON agenzia.promemoria FOR ALL TO agenziapro_runtime
 USING((agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente())
  AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi')
  AND agenzia.puo_leggere(agenzia_id,mandante_id,
    CASE WHEN origine->>'tipo'='articolo' THEN 'articoli.leggi' ELSE 'ordini.leggi' END));
GRANT SELECT,INSERT,UPDATE(stato,ricevuta) ON agenzia.promemoria TO agenziapro_runtime;
COMMIT;
