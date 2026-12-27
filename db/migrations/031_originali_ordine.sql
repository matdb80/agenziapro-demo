BEGIN;
-- Archivio privato dell'ordine. Nessuna assegnazione alle cartelle condivise
-- e nessun dato binario nelle righe, nel calcolo o nel registro degli invii.
CREATE TABLE agenzia.originali_ordine (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL, bozza_id uuid NOT NULL,
 revisione integer NOT NULL, posizione smallint NOT NULL CHECK (posizione BETWEEN 1 AND 8),
 operatore text NOT NULL,
 nome text NOT NULL CHECK (length(nome) BETWEEN 5 AND 160
   AND nome !~ '[[:cntrl:]/]' AND strpos(nome,chr(92))=0
   AND nome ~* '\.(pdf|jpg|jpeg|png|webp|docx|xls|xlsx|eml|msg)$'),
 contenuto bytea NOT NULL CHECK(octet_length(contenuto) BETWEEN 8 AND 10485760),
 impronta bytea GENERATED ALWAYS AS (sha256(contenuto)) STORED,
 FOREIGN KEY (agenzia_id,mandante_id,bozza_id) REFERENCES agenzia.bozze_ordini(agenzia_id,mandante_id,id),
 FOREIGN KEY (bozza_id,revisione) REFERENCES agenzia.revisioni_bozza(bozza_id,revisione),
 UNIQUE (bozza_id,revisione,posizione),
 UNIQUE (bozza_id,impronta)
);
ALTER TABLE agenzia.originali_ordine ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agenzia.originali_ordine FROM PUBLIC,agenziapro_runtime;
CREATE POLICY leggi_originali ON agenzia.originali_ordine FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'ordini.leggi'));
GRANT SELECT ON agenzia.originali_ordine TO agenziapro_runtime;

-- La 004 gestisce prezzi, autorizzazioni e concorrenza. Sotto lo stesso lock
-- anche gli originali devono coincidere in caso di ritrasmissione della richiesta.
CREATE FUNCTION agenzia.salva_bozza_originali(m uuid,b uuid,rev integer,d jsonb,v text,files jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE
 i record; esito jsonb; ripetuta boolean; f jsonb; dati_file bytea;
 totale integer:=0; pos integer:=0; nuova integer;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_compilare_bozza(i.agenzia_id,m) THEN
   RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(files) IS DISTINCT FROM 'array' OR jsonb_array_length(files)>8 THEN
   RAISE EXCEPTION 'allegati non validi' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(b::text,0));
 SELECT EXISTS(SELECT FROM agenzia.bozze_ordini
   WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND id=b AND revisione=rev+1) INTO ripetuta;
 esito:=agenzia.salva_bozza(m,b,rev,d,v);
 nuova:=(esito->>'revisione')::integer;
 IF ripetuta AND (SELECT count(*) FROM agenzia.originali_ordine
    WHERE bozza_id=b AND revisione=nuova)<>jsonb_array_length(files) THEN
   RAISE EXCEPTION 'allegati in conflitto' USING ERRCODE='40001';
 END IF;
 FOR f IN SELECT value FROM jsonb_array_elements(files) LOOP
   pos:=pos+1;
   dati_file:=decode(f->>'content','base64');
   totale:=totale+octet_length(dati_file);
   IF totale IS NULL OR totale>10485760 THEN
     RAISE EXCEPTION 'dimensione non valida' USING ERRCODE='22023';
   END IF;
   IF ripetuta THEN
     IF NOT EXISTS(SELECT FROM agenzia.originali_ordine o
        JOIN agenzia.revisioni_bozza r USING(bozza_id,revisione)
        WHERE o.bozza_id=b AND o.revisione=nuova AND o.posizione=pos AND r.utente_id=i.utente_id
        AND o.nome=f->>'filename' AND o.impronta=sha256(dati_file)) THEN
       RAISE EXCEPTION 'allegati in conflitto' USING ERRCODE='40001';
     END IF;
   ELSE
     INSERT INTO agenzia.originali_ordine(agenzia_id,mandante_id,bozza_id,revisione,posizione,operatore,nome,contenuto)
       VALUES(i.agenzia_id,m,b,nuova,pos,i.nome,f->>'filename',dati_file)
       ON CONFLICT(bozza_id,impronta) DO NOTHING;
     IF NOT FOUND THEN
       RAISE EXCEPTION 'originale gia presente' USING ERRCODE='P0031';
     END IF;
   END IF;
 END LOOP;
 RETURN esito;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.salva_bozza_originali(uuid,uuid,integer,jsonb,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.salva_bozza_originali(uuid,uuid,integer,jsonb,text,jsonb) TO agenziapro_runtime;
COMMIT;
