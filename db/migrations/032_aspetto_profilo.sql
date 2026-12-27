BEGIN;
CREATE TABLE agenzia.aspetto_profilo (
 agenzia_id uuid NOT NULL,
 utente_id uuid NOT NULL,
 tema text NOT NULL CHECK (tema IN ('agenda','inverno','primavera','estate','autunno','auto')),
 movimento boolean NOT NULL,
 versione integer NOT NULL DEFAULT 1 CHECK (versione > 0),
 PRIMARY KEY (agenzia_id,utente_id),
 FOREIGN KEY (agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id)
);
ALTER TABLE agenzia.aspetto_profilo ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.aspetto_profilo FORCE ROW LEVEL SECURITY;
CREATE POLICY aspetto_personale ON agenzia.aspetto_profilo FOR ALL TO agenziapro_runtime
 USING ((agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente()))
 WITH CHECK ((agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente()));
REVOKE ALL ON agenzia.aspetto_profilo FROM PUBLIC,agenziapro_runtime;
GRANT SELECT, INSERT, UPDATE(tema,movimento,versione) ON agenzia.aspetto_profilo TO agenziapro_runtime;
COMMIT;
