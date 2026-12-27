BEGIN;
CREATE TABLE agenzia.preferiti (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agenzia_id uuid NOT NULL,
 utente_id uuid NOT NULL,
 nome text NOT NULL CHECK (length(nome) BETWEEN 1 AND 100),
 url text NOT NULL CHECK (url ~ '^https?://[^/[:space:]@]+' AND length(url)<=4096),
 revisione integer NOT NULL DEFAULT 1 CHECK (revisione>0),
 creato_il timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id)
);
CREATE UNIQUE INDEX preferiti_url ON agenzia.preferiti(utente_id,md5(url));
ALTER TABLE agenzia.preferiti ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.preferiti FORCE ROW LEVEL SECURITY;
CREATE POLICY preferiti_personali ON agenzia.preferiti FOR ALL TO agenziapro_runtime
 USING ((agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente()))
 WITH CHECK ((agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente()));
GRANT SELECT,INSERT,DELETE,UPDATE(nome,url,revisione) ON agenzia.preferiti TO agenziapro_runtime;
COMMIT;
