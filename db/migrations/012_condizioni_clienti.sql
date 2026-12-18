BEGIN;
ALTER TABLE agenzia.clienti_mandanti
 ADD COLUMN porto text NOT NULL DEFAULT '' CHECK (porto IN ('','Assegnato','Franco','Addebito in fattura')),
 ADD COLUMN sopra_euro numeric(14,2),
 ADD CONSTRAINT soglia_franco CHECK (sopra_euro IS NULL OR (porto='Franco' AND sopra_euro>=0 AND sopra_euro<1000000000000));

CREATE TABLE agenzia.modalita_pagamento (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL,
 descrizione text NOT NULL CHECK (length(descrizione) BETWEEN 1 AND 200 AND descrizione ~ '[^[:space:]]'),
 attiva boolean NOT NULL DEFAULT true, revisione integer NOT NULL DEFAULT 1,
 FOREIGN KEY (agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id)
);
CREATE UNIQUE INDEX modalita_nome ON agenzia.modalita_pagamento
 (agenzia_id,mandante_id,lower(regexp_replace(btrim(descrizione),'[[:space:]]+',' ','g')));
REVOKE ALL ON agenzia.modalita_pagamento FROM PUBLIC,agenziapro_runtime;
ALTER TABLE agenzia.modalita_pagamento ENABLE ROW LEVEL SECURITY;
CREATE POLICY leggi_modalita ON agenzia.modalita_pagamento FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi'));
GRANT SELECT ON agenzia.modalita_pagamento TO agenziapro_runtime;

-- Stesse tre modalità iniziali anche per le ditte aggiunte dopo la migrazione.
CREATE FUNCTION agenzia.pagamenti_iniziali() RETURNS SETOF text LANGUAGE sql IMMUTABLE
 SET search_path=pg_catalog AS $$
 SELECT unnest(ARRAY['Ri.Ba 30gg fine mese','Anticipato','Merce pronta']);
$$;
REVOKE ALL ON FUNCTION agenzia.pagamenti_iniziali() FROM PUBLIC;
CREATE FUNCTION agenzia.nuovi_pagamenti() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path=pg_catalog,agenzia AS $$
BEGIN
 INSERT INTO agenzia.modalita_pagamento(agenzia_id,mandante_id,descrizione)
 SELECT NEW.agenzia_id,NEW.id,agenzia.pagamenti_iniziali();
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.nuovi_pagamenti() FROM PUBLIC;
CREATE TRIGGER mandante_pagamenti AFTER INSERT ON agenzia.mandanti
 FOR EACH ROW EXECUTE FUNCTION agenzia.nuovi_pagamenti();
INSERT INTO agenzia.modalita_pagamento(agenzia_id,mandante_id,descrizione)
 SELECT agenzia_id,id,agenzia.pagamenti_iniziali() FROM agenzia.mandanti;
-- Nessuna riscrittura di clienti o documenti, né copia di condizioni tra mandanti.
INSERT INTO agenzia.modalita_pagamento(agenzia_id,mandante_id,descrizione)
 SELECT DISTINCT agenzia_id,mandante_id,btrim(pagamento) FROM agenzia.clienti_mandanti
 WHERE pagamento ~ '[^[:space:]]' AND length(btrim(pagamento))<=200
 ORDER BY 1,2,3 ON CONFLICT DO NOTHING;

CREATE FUNCTION agenzia.salva_modalita(m uuid,chiave uuid,rev integer,nome text,abilitata boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; prima agenzia.modalita_pagamento%ROWTYPE; nuova agenzia.modalita_pagamento%ROWTYPE;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
    OR NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.scrivi') THEN
  RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 nome:=btrim(regexp_replace(nome,'[[:space:]]+',' ','g'));
 IF coalesce(length(nome),0) NOT BETWEEN 1 AND 200 OR abilitata IS NULL OR (chiave IS NULL)<>(rev IS NULL) THEN
  RAISE EXCEPTION 'dati non validi' USING ERRCODE='22023';
 END IF;
 IF chiave IS NULL THEN
  INSERT INTO agenzia.modalita_pagamento(agenzia_id,mandante_id,descrizione,attiva)
    VALUES(i.agenzia_id,m,nome,abilitata) RETURNING * INTO nuova;
 ELSE
  SELECT * INTO prima FROM agenzia.modalita_pagamento
   WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=chiave FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'modalita non trovata' USING ERRCODE='P0002'; END IF;
  IF rev IS DISTINCT FROM prima.revisione THEN RAISE EXCEPTION 'revisione superata' USING ERRCODE='40001'; END IF;
  UPDATE agenzia.modalita_pagamento SET descrizione=nome,attiva=abilitata,revisione=revisione+1
   WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=chiave RETURNING * INTO nuova;
 END IF;
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id,dettagli)
 VALUES(i.agenzia_id,i.utente_id,CASE WHEN chiave IS NULL THEN 'pagamento.crea' ELSE 'pagamento.modifica' END,
    nuova.id,jsonb_build_object('mandante_id',m,'prima',CASE WHEN chiave IS NULL THEN NULL ELSE to_jsonb(prima) END,'dopo',to_jsonb(nuova)));
 RETURN nuova.id;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.salva_modalita(uuid,uuid,integer,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.salva_modalita(uuid,uuid,integer,text,boolean) TO agenziapro_runtime;

-- Riprende la 010 per registrare porto e soglia nella stessa revisione e nello stesso audit.
CREATE OR REPLACE FUNCTION agenzia.salva_cliente(m uuid, scheda uuid, rev integer, dati jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia
AS $$
DECLARE i record; prima agenzia.clienti_mandanti%ROWTYPE;
        nuova agenzia.clienti_mandanti%ROWTYPE; cid uuid; codice text;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
    OR NOT agenzia.puo_leggere(i.agenzia_id,m,'clienti.scrivi') THEN
   RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(dati) IS DISTINCT FROM 'object'
    OR jsonb_typeof(dati->'partita_iva') IS DISTINCT FROM 'string'
    OR jsonb_typeof(dati->'ragione_sociale') IS DISTINCT FROM 'string'
    OR coalesce(dati->>'partita_iva','') !~ '[^[:space:]]' OR length(dati->>'partita_iva')>40
    OR coalesce(dati->>'ragione_sociale','') !~ '[^[:space:]]'
    OR nullif(btrim(dati->>'ragione_sociale'),'') IS NULL
    OR length(dati->>'codice_cliente')>80 OR length(dati->>'ragione_sociale')>250
    OR jsonb_typeof(dati->'attivo') IS DISTINCT FROM 'boolean' THEN
   RAISE EXCEPTION 'dati non validi' USING ERRCODE='22023';
 END IF;
 IF scheda IS NULL THEN
   IF rev IS NOT NULL THEN RAISE EXCEPTION 'revisione non valida' USING ERRCODE='22023'; END IF;
   IF nullif(btrim(dati->>'codice_cliente'),'') IS NOT NULL THEN
     RAISE EXCEPTION 'codice automatico' USING ERRCODE='22023';
   END IF;
   -- La riga del contatore serializza le creazioni concorrenti. Considera anche import successivi e clienti inattivi.
   INSERT INTO agenzia.progressivi_clienti AS p(agenzia_id,mandante_id,ultimo,larghezza)
    SELECT i.agenzia_id,m,coalesce(max(codice_cliente::numeric),0)+1,greatest(4,coalesce(max(length(codice_cliente)),0))
    FROM agenzia.clienti_mandanti
    WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND codice_cliente ~ '^[0-9]{1,80}$'
    ON CONFLICT(agenzia_id,mandante_id) DO UPDATE SET
     ultimo=greatest(p.ultimo+1,excluded.ultimo),larghezza=greatest(p.larghezza,excluded.larghezza)
    RETURNING lpad(ultimo::text,greatest(length(ultimo::text),larghezza),'0') INTO codice;
   INSERT INTO agenzia.clienti(agenzia_id,ragione_sociale)
    VALUES(i.agenzia_id,btrim(dati->>'ragione_sociale')) RETURNING id INTO cid;
   INSERT INTO agenzia.clienti_mandanti(agenzia_id,mandante_id,cliente_id,codice_cliente,ragione_sociale)
    VALUES(i.agenzia_id,m,cid,codice,btrim(dati->>'ragione_sociale'))
    RETURNING id INTO scheda;
 ELSE
   SELECT * INTO prima FROM agenzia.clienti_mandanti
    WHERE id=scheda AND agenzia_id=i.agenzia_id AND mandante_id=m FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'scheda non trovata' USING ERRCODE='P0002'; END IF;
   IF coalesce(nullif(btrim(dati->>'codice_cliente'),''),prima.codice_cliente)<>prima.codice_cliente THEN
     RAISE EXCEPTION 'codice non modificabile' USING ERRCODE='22023';
   END IF;
   IF rev IS DISTINCT FROM prima.revisione THEN
     RAISE EXCEPTION 'revisione superata' USING ERRCODE='40001';
   END IF;
 END IF;
 IF dati ? 'porto' AND (jsonb_typeof(dati->'porto') IS DISTINCT FROM 'string'
   OR dati->>'porto' NOT IN ('','Assegnato','Franco','Addebito in fattura')) THEN
   RAISE EXCEPTION 'porto non valido' USING ERRCODE='22023';
 END IF;
 IF nullif(dati->>'sopra_euro','') IS NOT NULL AND
    (coalesce(dati->>'porto','')<>'Franco' OR dati->>'sopra_euro' !~ '^[0-9]{1,12}([.][0-9]{1,2})?$') THEN
   RAISE EXCEPTION 'soglia non valida' USING ERRCODE='22023';
 END IF;
 -- Conservo la dicitura storica sulle schede. Solo per una scelta nuova verifico il catalogo.
 IF coalesce(dati->>'pagamento','')<>'' AND dati->>'pagamento' IS DISTINCT FROM prima.pagamento THEN
   PERFORM 1 FROM agenzia.modalita_pagamento p WHERE p.agenzia_id=i.agenzia_id AND p.mandante_id=m
      AND p.attiva AND p.descrizione=dati->>'pagamento' FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'modalita non disponibile' USING ERRCODE='P0012'; END IF;
 END IF;
 UPDATE agenzia.clienti_mandanti SET
  porto=coalesce(dati->>'porto',porto),
  sopra_euro=CASE WHEN dati ? 'porto' THEN nullif(dati->>'sopra_euro','')::numeric ELSE sopra_euro END,
  ragione_sociale=btrim(dati->>'ragione_sociale'),
  indirizzo=coalesce(dati->>'indirizzo',''),cap=coalesce(dati->>'cap',''),
  citta=coalesce(dati->>'citta',''),provincia=coalesce(dati->>'provincia',''),
  zona=coalesce(dati->>'zona',''),partita_iva=btrim(dati->>'partita_iva'),
  codice_fiscale=coalesce(dati->>'codice_fiscale',''),email=coalesce(dati->>'email',''),
  email_referenti=coalesce(dati->'email_referenti',email_referenti),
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
