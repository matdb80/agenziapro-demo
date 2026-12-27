BEGIN;
-- Mantiene i prefissi esteri. Per undici cifre senza prefisso assume IT.
CREATE OR REPLACE FUNCTION agenzia.iva_normalizzata(v text) RETURNS text
 LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT CASE WHEN k ~ '^[0-9]{11}$' THEN 'IT'||k ELSE k END
 FROM (SELECT regexp_replace(upper(v),'[[:space:]./-]+','','g') k) n
$$;
CREATE INDEX IF NOT EXISTS clienti_iva_agenzia ON agenzia.clienti_mandanti(agenzia_id,agenzia.iva_normalizzata(partita_iva));
CREATE OR REPLACE FUNCTION agenzia.sede_normalizzata(v text) RETURNS text
 LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT regexp_replace(upper(coalesce(v,'')),'[[:space:].,/-]+','','g')
$$;
CREATE OR REPLACE FUNCTION agenzia.salva_cliente(m uuid, scheda uuid, rev integer, dati jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia
AS $$
DECLARE i record; prima agenzia.clienti_mandanti%ROWTYPE;
        nuova agenzia.clienti_mandanti%ROWTYPE; cid uuid; codice text;
        iva text:=agenzia.iva_normalizzata(dati->>'partita_iva');
        relazione uuid:=(dati->>'collega')::uuid;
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
 IF iva IS NULL OR iva='' THEN RAISE EXCEPTION 'iva mancante' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(i.agenzia_id::text||iva,0));
 IF scheda IS NULL THEN
   IF relazione IS NOT NULL THEN
     SELECT c.cliente_id INTO cid FROM agenzia.clienti_mandanti c
      WHERE c.id=relazione AND c.agenzia_id=i.agenzia_id AND agenzia.iva_normalizzata(c.partita_iva)=iva
        AND agenzia.puo_leggere(i.agenzia_id,c.mandante_id,'clienti.leggi') FOR SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'scheda da collegare non disponibile' USING ERRCODE='P0026'; END IF;
   ELSIF EXISTS(SELECT FROM agenzia.clienti_mandanti c
      WHERE c.agenzia_id=i.agenzia_id AND agenzia.iva_normalizzata(c.partita_iva)=iva
        AND agenzia.puo_leggere(i.agenzia_id,c.mandante_id,'clienti.leggi')) THEN
     RAISE EXCEPTION 'partita IVA gia registrata' USING ERRCODE='P0026';
   END IF;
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
   IF cid IS NULL THEN
   INSERT INTO agenzia.clienti(agenzia_id,ragione_sociale)
    VALUES(i.agenzia_id,btrim(dati->>'ragione_sociale')) RETURNING id INTO cid;
   END IF;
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
 IF rev IS NOT NULL AND agenzia.iva_normalizzata(prima.partita_iva) IS DISTINCT FROM iva AND
    (EXISTS(SELECT FROM agenzia.clienti_mandanti c WHERE c.agenzia_id=i.agenzia_id AND c.cliente_id=prima.cliente_id
       AND c.id<>scheda AND agenzia.iva_normalizzata(c.partita_iva) NOT IN ('',iva))
     OR EXISTS(SELECT FROM agenzia.clienti_mandanti c WHERE c.agenzia_id=i.agenzia_id AND c.id<>scheda
       AND agenzia.iva_normalizzata(c.partita_iva)=iva AND c.cliente_id<>prima.cliente_id
       AND agenzia.puo_leggere(i.agenzia_id,c.mandante_id,'clienti.leggi'))) THEN
   RAISE EXCEPTION 'identita da verificare' USING ERRCODE='P0026';
 END IF;
 -- Non bloccare correzioni di recapiti nei duplicati preesistenti.
 IF (rev IS NULL OR agenzia.iva_normalizzata(prima.partita_iva) IS DISTINCT FROM iva
   OR agenzia.sede_normalizzata(prima.indirizzo)<>agenzia.sede_normalizzata(dati->>'indirizzo')
   OR agenzia.sede_normalizzata(prima.citta)<>agenzia.sede_normalizzata(dati->>'citta'))
 AND EXISTS(SELECT FROM agenzia.clienti_mandanti c WHERE c.agenzia_id=i.agenzia_id AND c.mandante_id=m
   AND c.id<>scheda AND agenzia.iva_normalizzata(c.partita_iva)=iva AND (
    agenzia.sede_normalizzata(dati->>'indirizzo')='' OR
    (agenzia.sede_normalizzata(c.indirizzo)=agenzia.sede_normalizzata(dati->>'indirizzo')
    AND agenzia.sede_normalizzata(c.citta)=agenzia.sede_normalizzata(dati->>'citta')))) THEN
   RAISE EXCEPTION 'sede gia presente' USING ERRCODE='P0027';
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
COMMIT;
