BEGIN;
CREATE TABLE agenzia.progressivi_clienti(
 agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,
 ultimo numeric(80,0) NOT NULL,larghezza integer NOT NULL CHECK(larghezza BETWEEN 1 AND 80),
 PRIMARY KEY(agenzia_id,mandante_id),
 FOREIGN KEY(agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id)
);
REVOKE ALL ON agenzia.progressivi_clienti FROM PUBLIC,agenziapro_runtime;
ALTER TABLE agenzia.progressivi_clienti ENABLE ROW LEVEL SECURITY;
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
 UPDATE agenzia.clienti_mandanti SET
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
