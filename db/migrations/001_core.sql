-- AgenziaPro: primo schema operativo, esclusivamente su database dedicato.
-- Eseguire come proprietario di migrazione, NON come utente runtime.
-- I codici e le chiavi esterne FileMaker restano da confermare.
BEGIN;
CREATE SCHEMA agenzia;
REVOKE ALL ON SCHEMA agenzia FROM PUBLIC;
CREATE ROLE agenziapro_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE TABLE agenzia.agenzie (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (btrim(nome) <> '')
);
CREATE TABLE agenzia.mandanti (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL REFERENCES agenzia.agenzie(id),
  codice text NOT NULL CHECK (btrim(codice) <> ''),
  nome text NOT NULL,
  UNIQUE (agenzia_id, codice),
  UNIQUE (agenzia_id, id)
);
CREATE TABLE agenzia.utenti (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL REFERENCES agenzia.agenzie(id),
  issuer text NOT NULL,
  subject text NOT NULL,
  nome text NOT NULL,
  attivo boolean NOT NULL DEFAULT true,
  UNIQUE (issuer, subject, agenzia_id),
  UNIQUE (agenzia_id, id)
);
-- Nessuna password nel database applicativo. Il provider di accesso viene
-- integrato in una fase successiva; queste sessioni sono opache e revocabili.
CREATE TABLE agenzia.sessioni (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  utente_id uuid NOT NULL REFERENCES agenzia.utenti(id),
  creata_il timestamptz NOT NULL DEFAULT now(),
  scade_il timestamptz NOT NULL,
  revocata_il timestamptz,
  CHECK (scade_il > creata_il)
);
CREATE TABLE agenzia.abilitazioni (
  agenzia_id uuid NOT NULL,
  utente_id uuid NOT NULL,
  mandante_id uuid NOT NULL,
  privilegio text NOT NULL CHECK (privilegio IN ('ordini.leggi','fatture.leggi')),
  PRIMARY KEY (utente_id, mandante_id, privilegio),
  FOREIGN KEY (agenzia_id, utente_id) REFERENCES agenzia.utenti(agenzia_id,id),
  FOREIGN KEY (agenzia_id, mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id)
);
CREATE TABLE agenzia.clienti (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL REFERENCES agenzia.agenzie(id),
  ragione_sociale text NOT NULL,
  UNIQUE (agenzia_id,id)
);
CREATE TABLE agenzia.clienti_mandanti (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL,
  mandante_id uuid NOT NULL,
  cliente_id uuid NOT NULL,
  codice_cliente text NOT NULL CHECK (btrim(codice_cliente) <> ''),
  FOREIGN KEY (agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id),
  FOREIGN KEY (agenzia_id,cliente_id) REFERENCES agenzia.clienti(agenzia_id,id),
  UNIQUE (agenzia_id,mandante_id,id),
  UNIQUE (agenzia_id,mandante_id,codice_cliente)
);
CREATE TABLE agenzia.articoli (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL,
  mandante_id uuid NOT NULL,
  codice text NOT NULL CHECK (btrim(codice) <> ''),
  descrizione text NOT NULL,
  famiglia text,
  FOREIGN KEY (agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id),
  UNIQUE (agenzia_id,mandante_id,id),
  UNIQUE (agenzia_id,mandante_id,codice)
);
CREATE TABLE agenzia.ordini (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL,
  mandante_id uuid NOT NULL,
  cliente_mandante_id uuid NOT NULL,
  numero text NOT NULL,
  chiave_sorgente text,
  data_ordine date NOT NULL,
  stato text NOT NULL CHECK (stato IN ('bozza','da_inoltrare','inoltrato','storico_non_classificato')),
  valuta char(3) NOT NULL CHECK (valuta ~ '^[A-Z]{3}$'),
  imponibile numeric(20,4) NOT NULL CHECK (imponibile >= 0 AND imponibile < 'Infinity'::numeric),
  UNIQUE (agenzia_id,mandante_id,id),
  UNIQUE (agenzia_id,mandante_id,chiave_sorgente),
  FOREIGN KEY (agenzia_id,mandante_id,cliente_mandante_id)
    REFERENCES agenzia.clienti_mandanti(agenzia_id,mandante_id,id)
);
CREATE TABLE agenzia.righe_ordine (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL,
  mandante_id uuid NOT NULL,
  ordine_id uuid NOT NULL,
  articolo_id uuid,
  posizione integer NOT NULL CHECK (posizione > 0),
  codice_snapshot text NOT NULL,
  descrizione_snapshot text NOT NULL,
  quantita numeric(20,6) NOT NULL CHECK (quantita > 0 AND quantita < 'Infinity'::numeric),
  um text NOT NULL,
  listino_unitario numeric(20,6) NOT NULL CHECK (listino_unitario >= 0 AND listino_unitario < 'Infinity'::numeric),
  sconti_sequenza numeric(9,6)[] NOT NULL DEFAULT '{}',
  netto_unitario numeric(20,6) NOT NULL CHECK (netto_unitario >= 0 AND netto_unitario < 'Infinity'::numeric),
  importo numeric(20,4) NOT NULL CHECK (importo >= 0 AND importo < 'Infinity'::numeric),
  UNIQUE (ordine_id,posizione),
  FOREIGN KEY (agenzia_id,mandante_id,ordine_id)
    REFERENCES agenzia.ordini(agenzia_id,mandante_id,id),
  FOREIGN KEY (agenzia_id,mandante_id,articolo_id)
    REFERENCES agenzia.articoli(agenzia_id,mandante_id,id),
  CHECK (array_position(sconti_sequenza,NULL) IS NULL
     AND 0 <= ALL(sconti_sequenza) AND 100 >= ALL(sconti_sequenza))
);
-- Le fatture non sono derivate dal valore dell'ordine.
CREATE TABLE agenzia.documenti_fatturazione (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL,
  mandante_id uuid NOT NULL,
  cliente_mandante_id uuid NOT NULL,
  chiave_sorgente text NOT NULL,
  numero text NOT NULL,
  data_documento date NOT NULL,
  natura text NOT NULL CHECK (natura IN ('fattura','nota_credito','da_classificare')),
  valuta char(3) NOT NULL CHECK (valuta ~ '^[A-Z]{3}$'),
  imponibile numeric(20,4) NOT NULL CHECK (abs(imponibile) < 'Infinity'::numeric),
  verificato boolean NOT NULL DEFAULT false,
  UNIQUE (agenzia_id,mandante_id,chiave_sorgente),
  FOREIGN KEY (agenzia_id,mandante_id,cliente_mandante_id)
    REFERENCES agenzia.clienti_mandanti(agenzia_id,mandante_id,id)
);
CREATE INDEX ordini_storico ON agenzia.ordini (agenzia_id,mandante_id,cliente_mandante_id,data_ordine DESC,id);
CREATE INDEX ordini_elenco ON agenzia.ordini (agenzia_id,mandante_id,data_ordine DESC,id);
CREATE INDEX righe_articolo ON agenzia.righe_ordine (agenzia_id,mandante_id,articolo_id,ordine_id);
CREATE INDEX fatture_storico ON agenzia.documenti_fatturazione (agenzia_id,mandante_id,cliente_mandante_id,data_documento DESC,id);

-- Staging non esposto al ruolo runtime; dati grezzi mai nel frontend.
CREATE TABLE agenzia.lotti_import (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL REFERENCES agenzia.agenzie(id),
  sorgente text NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  versione_mappatura text NOT NULL,
  stato text NOT NULL DEFAULT 'staging' CHECK (stato IN ('staging','verificato','approvato','importato','scartato')),
  creato_il timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agenzia_id,sorgente,sha256,versione_mappatura)
);
CREATE TABLE agenzia.record_staging (
  lotto_id uuid NOT NULL REFERENCES agenzia.lotti_import(id),
  file_relativo text NOT NULL,
  posizione bigint NOT NULL CHECK (posizione > 0),
  dati_originali jsonb NOT NULL,
  esito text NOT NULL DEFAULT 'da_verificare' CHECK (esito IN ('da_verificare','valido','ambiguo','scartato','fuori_periodo')),
  motivo text,
  PRIMARY KEY (lotto_id,file_relativo,posizione)
);
CREATE TABLE agenzia.audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agenzia_id uuid NOT NULL REFERENCES agenzia.agenzie(id),
  utente_id uuid NOT NULL,
  azione text NOT NULL,
  oggetto_id uuid NOT NULL,
  istante timestamptz NOT NULL DEFAULT now(),
  dettagli jsonb NOT NULL DEFAULT '{}',
  FOREIGN KEY (agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id)
);

-- Il backend imposta l'hash del token SOLO nella transazione corrente.
-- Le funzioni controllano scadenza, revoca, stato utente e abilitazioni
-- persistenti a ogni richiesta. Nessun identificativo utente dal client.
CREATE FUNCTION agenzia.identita_corrente()
RETURNS TABLE (utente_id uuid, agenzia_id uuid, nome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, agenzia
AS $$
  SELECT u.id,u.agenzia_id,u.nome
  FROM agenzia.sessioni s JOIN agenzia.utenti u ON u.id=s.utente_id
  WHERE s.token_hash=current_setting('agenziapro.session_hash',true)
    AND s.revocata_il IS NULL AND s.scade_il > now() AND u.attivo
$$;
CREATE FUNCTION agenzia.puo_leggere(a uuid,m uuid,p text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, agenzia
AS $$
  SELECT EXISTS (
    SELECT 1 FROM agenzia.identita_corrente() i
    JOIN agenzia.abilitazioni b ON b.utente_id=i.utente_id AND b.agenzia_id=i.agenzia_id
    WHERE b.agenzia_id=a AND b.mandante_id=m AND b.privilegio=p
  )
$$;
REVOKE ALL ON FUNCTION agenzia.identita_corrente() FROM PUBLIC;
REVOKE ALL ON FUNCTION agenzia.puo_leggere(uuid,uuid,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA agenzia TO agenziapro_runtime;
GRANT EXECUTE ON FUNCTION agenzia.identita_corrente(),agenzia.puo_leggere(uuid,uuid,text) TO agenziapro_runtime;
ALTER TABLE agenzia.ordini ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.ordini FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_ordini ON agenzia.ordini FOR SELECT TO agenziapro_runtime
  USING (agenzia.puo_leggere(agenzia_id,mandante_id,'ordini.leggi'));
ALTER TABLE agenzia.righe_ordine ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.righe_ordine FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_righe ON agenzia.righe_ordine FOR SELECT TO agenziapro_runtime
  USING (agenzia.puo_leggere(agenzia_id,mandante_id,'ordini.leggi'));
ALTER TABLE agenzia.documenti_fatturazione ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.documenti_fatturazione FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_fatture ON agenzia.documenti_fatturazione FOR SELECT TO agenziapro_runtime
  USING (agenzia.puo_leggere(agenzia_id,mandante_id,'fatture.leggi'));
GRANT SELECT ON agenzia.ordini,agenzia.righe_ordine,agenzia.documenti_fatturazione TO agenziapro_runtime;
COMMIT;
