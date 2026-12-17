BEGIN;
ALTER TABLE agenzia.clienti_mandanti ADD COLUMN email_referenti jsonb NOT NULL DEFAULT '[]'::jsonb
 CHECK (jsonb_typeof(email_referenti)='array' AND jsonb_array_length(email_referenti)<=20);

CREATE OR REPLACE FUNCTION agenzia.salva_cliente(m uuid, scheda uuid, rev integer, dati jsonb)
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
