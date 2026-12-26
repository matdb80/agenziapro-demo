BEGIN;
-- Il codice FAM resta un testo (es. 0981). La legenda, se fornita, è distinta per mandante.
CREATE TABLE agenzia.famiglie_articoli (
 agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,
 codice text NOT NULL CHECK(btrim(codice)<>''),descrizione text NOT NULL CHECK(btrim(descrizione)<>''),
 PRIMARY KEY (agenzia_id,mandante_id,codice),
 FOREIGN KEY (agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id)
);
ALTER TABLE agenzia.famiglie_articoli ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agenzia.famiglie_articoli FROM PUBLIC,agenziapro_runtime;
CREATE POLICY leggi_famiglie ON agenzia.famiglie_articoli FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'articoli.leggi'));
GRANT SELECT ON agenzia.famiglie_articoli TO agenziapro_runtime;
COMMIT;
