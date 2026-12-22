BEGIN;
CREATE TABLE agenzia.gestori_segnalazioni (
 agenzia_id uuid NOT NULL, utente_id uuid NOT NULL,
 PRIMARY KEY (agenzia_id,utente_id),
 FOREIGN KEY (agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id)
);
CREATE TABLE agenzia.segnalazioni (
 id uuid PRIMARY KEY,
 numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 agenzia_id uuid NOT NULL, utente_id uuid NOT NULL, autore text NOT NULL,
 creata_il timestamptz NOT NULL DEFAULT now(),
 mandante_id uuid, mandante text, pagina text NOT NULL CHECK(length(pagina) BETWEEN 1 AND 160),
 cliente text NOT NULL DEFAULT '' CHECK(length(cliente)<=120),
 ordine text NOT NULL DEFAULT '' CHECK(length(ordine)<=160),
 tipo text NOT NULL CHECK(tipo IN ('errore','miglioramento','funzione')),
 criticita text NOT NULL CHECK(criticita IN ('normale','bloccante')),
 titolo text NOT NULL CHECK(length(btrim(titolo)) BETWEEN 1 AND 150),
 descrizione text NOT NULL CHECK(length(btrim(descrizione)) BETWEEN 1 AND 5000),
 immagine text CHECK(octet_length(immagine)<=410000),
 stato text NOT NULL DEFAULT 'nuova' CHECK(stato IN
  ('nuova','da_pianificare','in_lavorazione','risolta_collaudo','rilasciata','duplicata','non_riproducibile')),
 revisione int NOT NULL DEFAULT 1,
 aggiornata_il timestamptz NOT NULL DEFAULT now(),gestore_id uuid,annullata_il timestamptz,
 avviso_preso_il timestamptz,avviso_inviato_il timestamptz,
 FOREIGN KEY (agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY (agenzia_id,gestore_id) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY (agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id)
);
CREATE INDEX segnalazioni_registro ON agenzia.segnalazioni(agenzia_id,numero DESC) WHERE annullata_il IS NULL;
CREATE INDEX segnalazioni_utente ON agenzia.segnalazioni(agenzia_id,utente_id,numero DESC) WHERE annullata_il IS NULL;
CREATE INDEX segnalazioni_avvisi ON agenzia.segnalazioni(agenzia_id,numero) WHERE criticita='bloccante' AND annullata_il IS NULL AND avviso_inviato_il IS NULL;
ALTER TABLE agenzia.gestori_segnalazioni ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.segnalazioni ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agenzia.gestori_segnalazioni,agenzia.segnalazioni FROM PUBLIC,agenziapro_runtime;
CREATE POLICY gestore_corrente ON agenzia.gestori_segnalazioni FOR SELECT TO agenziapro_runtime
 USING ((agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente()));
GRANT SELECT ON agenzia.gestori_segnalazioni TO agenziapro_runtime;
CREATE POLICY consulta_segnalazioni ON agenzia.segnalazioni FOR SELECT TO agenziapro_runtime
 USING ((annullata_il IS NULL AND (agenzia_id,utente_id) IN (SELECT agenzia_id,utente_id FROM agenzia.identita_corrente()))
 OR agenzia_id IN (SELECT agenzia_id FROM agenzia.gestori_segnalazioni));
CREATE POLICY inserisci_segnalazione ON agenzia.segnalazioni FOR INSERT TO agenziapro_runtime
 WITH CHECK ((agenzia_id,utente_id,autore) IN (SELECT agenzia_id,utente_id,nome FROM agenzia.identita_corrente())
 AND (mandante_id IS NULL OR mandante_id IN (SELECT id FROM agenzia.mandanti_correnti())));
CREATE POLICY gestisci_segnalazioni ON agenzia.segnalazioni FOR UPDATE TO agenziapro_runtime
 USING (annullata_il IS NULL AND agenzia_id IN (SELECT agenzia_id FROM agenzia.gestori_segnalazioni))
 WITH CHECK ((agenzia_id,gestore_id) IN (SELECT agenzia_id,utente_id FROM agenzia.gestori_segnalazioni));
GRANT SELECT, INSERT(id,agenzia_id,utente_id,autore,mandante_id,mandante,pagina,cliente,ordine,tipo,criticita,titolo,descrizione,immagine),
 UPDATE(stato,revisione,aggiornata_il,gestore_id,annullata_il) ON agenzia.segnalazioni TO agenziapro_runtime;
COMMIT;
