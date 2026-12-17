BEGIN;
-- Scheda operativa distinta per rapporto cliente/mandante; non modifica
-- l'identità comune del cliente e non presume le chiavi FileMaker.
ALTER TABLE agenzia.abilitazioni ADD CHECK (privilegio IN
 ('ordini.leggi','fatture.leggi','clienti.leggi','clienti.scrivi','articoli.leggi'));
ALTER TABLE agenzia.abilitazioni DROP CONSTRAINT abilitazioni_privilegio_check;
ALTER TABLE agenzia.clienti_mandanti
 ADD COLUMN ragione_sociale text,
 ADD COLUMN indirizzo text NOT NULL DEFAULT '',
 ADD COLUMN cap text NOT NULL DEFAULT '',
 ADD COLUMN citta text NOT NULL DEFAULT '',
 ADD COLUMN provincia text NOT NULL DEFAULT '',
 ADD COLUMN zona text NOT NULL DEFAULT '',
 ADD COLUMN partita_iva text NOT NULL DEFAULT '',
 ADD COLUMN codice_fiscale text NOT NULL DEFAULT '',
 ADD COLUMN email text NOT NULL DEFAULT '',
 ADD COLUMN telefono text NOT NULL DEFAULT '',
 ADD COLUMN referente text NOT NULL DEFAULT '',
 ADD COLUMN pagamento text NOT NULL DEFAULT '',
 ADD COLUMN tipologia text NOT NULL DEFAULT '',
 ADD COLUMN merceologia text NOT NULL DEFAULT '',
 ADD COLUMN note text NOT NULL DEFAULT '',
 ADD COLUMN attivo boolean NOT NULL DEFAULT true,
 ADD COLUMN revisione integer NOT NULL DEFAULT 1 CHECK (revisione > 0),
 ADD COLUMN aggiornato_il timestamptz NOT NULL DEFAULT now();
UPDATE agenzia.clienti_mandanti cm SET ragione_sociale=c.ragione_sociale
 FROM agenzia.clienti c WHERE c.id=cm.cliente_id AND c.agenzia_id=cm.agenzia_id;
ALTER TABLE agenzia.clienti_mandanti ALTER COLUMN ragione_sociale SET NOT NULL;
ALTER TABLE agenzia.clienti_mandanti ADD CHECK (btrim(ragione_sociale) <> '');
CREATE INDEX clienti_mandanti_ricerca ON agenzia.clienti_mandanti
 (agenzia_id,mandante_id,ragione_sociale,id);
ALTER TABLE agenzia.clienti_mandanti ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.clienti_mandanti FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_clienti ON agenzia.clienti_mandanti FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi'));
ALTER TABLE agenzia.articoli ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.articoli FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_articoli ON agenzia.articoli FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'articoli.leggi'));
GRANT SELECT ON agenzia.clienti_mandanti,agenzia.articoli TO agenziapro_runtime;

-- Unico ingresso in scrittura, autorizzato nel DB. L'API valida i campi
-- in anticipo; anche la funzione rifiuta input mancanti e revisioni obsolete.
CREATE FUNCTION agenzia.salva_cliente(m uuid, scheda uuid, rev integer, dati jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia
AS $$
DECLARE i record; prima agenzia.clienti_mandanti%ROWTYPE;
        nuova agenzia.clienti_mandanti%ROWTYPE; cid uuid;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
    OR NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.scrivi') THEN
   RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(dati) IS DISTINCT FROM 'object'
    OR nullif(btrim(dati->>'codice_cliente'),'') IS NULL
    OR nullif(btrim(dati->>'ragione_sociale'),'') IS NULL
    OR length(dati->>'codice_cliente')>80 OR length(dati->>'ragione_sociale')>250
    OR jsonb_typeof(dati->'attivo') IS DISTINCT FROM 'boolean' THEN
   RAISE EXCEPTION 'dati non validi' USING ERRCODE='22023';
 END IF;
 IF scheda IS NULL THEN
   IF rev IS NOT NULL THEN RAISE EXCEPTION 'revisione non valida' USING ERRCODE='22023'; END IF;
   INSERT INTO agenzia.clienti(agenzia_id,ragione_sociale)
    VALUES(i.agenzia_id,btrim(dati->>'ragione_sociale')) RETURNING id INTO cid;
   INSERT INTO agenzia.clienti_mandanti(agenzia_id,mandante_id,cliente_id,codice_cliente,ragione_sociale)
    VALUES(i.agenzia_id,m,cid,btrim(dati->>'codice_cliente'),btrim(dati->>'ragione_sociale'))
    RETURNING id INTO scheda;
 ELSE
   SELECT * INTO prima FROM agenzia.clienti_mandanti
    WHERE id=scheda AND agenzia_id=i.agenzia_id AND mandante_id=m FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'scheda non trovata' USING ERRCODE='P0002'; END IF;
   IF rev IS DISTINCT FROM prima.revisione THEN
     RAISE EXCEPTION 'revisione superata' USING ERRCODE='40001';
   END IF;
 END IF;
 UPDATE agenzia.clienti_mandanti SET codice_cliente=btrim(dati->>'codice_cliente'),
  ragione_sociale=btrim(dati->>'ragione_sociale'),
  indirizzo=coalesce(dati->>'indirizzo',''),cap=coalesce(dati->>'cap',''),
  citta=coalesce(dati->>'citta',''),provincia=coalesce(dati->>'provincia',''),
  zona=coalesce(dati->>'zona',''),partita_iva=coalesce(dati->>'partita_iva',''),
  codice_fiscale=coalesce(dati->>'codice_fiscale',''),email=coalesce(dati->>'email',''),
  telefono=coalesce(dati->>'telefono',''),referente=coalesce(dati->>'referente',''),
  pagamento=coalesce(dati->>'pagamento',''),tipologia=coalesce(dati->>'tipologia',''),
  merceologia=coalesce(dati->>'merceologia',''),note=coalesce(dati->>'note',''),
  attivo=(dati->>'attivo')::boolean,
  revisione=CASE WHEN rev IS NULL THEN 1 ELSE revisione+1 END,aggiornato_il=now()
 WHERE id=scheda AND agenzia_id=i.agenzia_id AND mandante_id=m RETURNING * INTO nuova;
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id,dettagli)
 VALUES(i.agenzia_id,i.utente_id,CASE WHEN rev IS NULL THEN 'cliente.creato' ELSE 'cliente.modificato' END,
   scheda,jsonb_build_object('mandante_id',m,'prima',CASE WHEN rev IS NULL THEN NULL ELSE to_jsonb(prima) END,'dopo',to_jsonb(nuova)));
 RETURN scheda;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.salva_cliente(uuid,uuid,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.salva_cliente(uuid,uuid,integer,jsonb) TO agenziapro_runtime;
COMMIT;
