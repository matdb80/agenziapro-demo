BEGIN;
-- Identità verificata dal solo backend; mai ricavata da parametri utente.
-- Una stessa identità associata a più agenzie è rifiutata finché non sarà
-- implementata la selezione esplicita dell'agenzia con controllo server.
CREATE OR REPLACE FUNCTION agenzia.identita_corrente()
RETURNS TABLE (utente_id uuid, agenzia_id uuid, nome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, agenzia
AS $$
  WITH candidati AS (
    SELECT u.id,u.agenzia_id,u.nome
    FROM agenzia.utenti u
    WHERE u.issuer=current_setting('agenziapro.issuer',true)
      AND u.subject=current_setting('agenziapro.subject',true) AND u.attivo
  )
  SELECT c.id,c.agenzia_id,c.nome FROM candidati c
  WHERE (SELECT count(*) FROM candidati)=1
$$;
CREATE FUNCTION agenzia.mandanti_correnti()
RETURNS TABLE (id uuid, nome text, ordini boolean, fatture boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, agenzia
AS $$
 SELECT m.id,m.nome,
   bool_or(b.privilegio='ordini.leggi'),bool_or(b.privilegio='fatture.leggi')
 FROM agenzia.identita_corrente() i
 JOIN agenzia.abilitazioni b ON b.utente_id=i.utente_id AND b.agenzia_id=i.agenzia_id
 JOIN agenzia.mandanti m ON m.agenzia_id=b.agenzia_id AND m.id=b.mandante_id
 GROUP BY m.id,m.nome
$$;
REVOKE ALL ON FUNCTION agenzia.mandanti_correnti() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.mandanti_correnti() TO agenziapro_runtime;
COMMIT;
