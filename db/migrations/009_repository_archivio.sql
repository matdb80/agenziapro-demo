BEGIN;
-- Una sola copia binaria per agenzia; nomi e date sono propri della cartella.
CREATE TABLE agenzia.documenti_interni (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 agenzia_id uuid NOT NULL REFERENCES agenzia.agenzie(id),
 contenuto bytea NOT NULL CHECK(octet_length(contenuto) BETWEEN 8 AND 10485760),
 impronta bytea GENERATED ALWAYS AS (sha256(contenuto)) STORED,
 UNIQUE(agenzia_id,impronta), UNIQUE(agenzia_id,id)
);
CREATE TABLE agenzia.cartelle_documenti (
 agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL, documento_id uuid NOT NULL,
 autore_id uuid NOT NULL, nome text NOT NULL CHECK(length(nome) BETWEEN 5 AND 160),
 inserito timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(agenzia_id,mandante_id,documento_id),
 FOREIGN KEY(agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,autore_id) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,documento_id) REFERENCES agenzia.documenti_interni(agenzia_id,id)
);
CREATE INDEX documenti_per_cartella ON agenzia.cartelle_documenti(mandante_id,inserito DESC,documento_id);
CREATE INDEX cartelle_per_documento ON agenzia.cartelle_documenti(documento_id);
ALTER TABLE agenzia.cartelle_documenti ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.documenti_interni ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agenzia.cartelle_documenti,agenzia.documenti_interni FROM PUBLIC,agenziapro_runtime;
CREATE POLICY consulta_cartella ON agenzia.cartelle_documenti FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi'));
CREATE POLICY consulta_file ON agenzia.documenti_interni FOR SELECT TO agenziapro_runtime
 USING (EXISTS(SELECT FROM agenzia.cartelle_documenti c WHERE c.documento_id=documenti_interni.id AND c.agenzia_id=documenti_interni.agenzia_id));
GRANT SELECT ON agenzia.cartelle_documenti,agenzia.documenti_interni TO agenziapro_runtime;
CREATE FUNCTION agenzia.archivia_documento(titolo text, dati bytea, ditte uuid[]) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; doc uuid; aggiunte integer;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR coalesce(cardinality(ditte),0) NOT BETWEEN 1 AND 100
   OR EXISTS(SELECT FROM unnest(ditte) m WHERE NOT (agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
     AND agenzia.puo_leggere(i.agenzia_id,m,'clienti.scrivi'))) THEN
   RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF titolo IS NULL OR titolo !~* '\.(pdf|xlsx|xls)$' OR titolo ~ '[[:cntrl:]/]' OR strpos(titolo,chr(92))>0
   OR length(titolo) NOT BETWEEN 5 AND 160 OR coalesce(octet_length(dati),0) NOT BETWEEN 8 AND 10485760 THEN
   RAISE EXCEPTION 'documento non valido' USING ERRCODE='22023';
 END IF;
 INSERT INTO agenzia.documenti_interni(agenzia_id,contenuto) VALUES(i.agenzia_id,dati)
   ON CONFLICT(agenzia_id,impronta) DO NOTHING RETURNING id INTO doc;
 IF doc IS NULL THEN
  SELECT id INTO STRICT doc FROM agenzia.documenti_interni WHERE agenzia_id=i.agenzia_id AND impronta=sha256(dati);
 END IF;
 INSERT INTO agenzia.cartelle_documenti(agenzia_id,mandante_id,documento_id,autore_id,nome)
   SELECT i.agenzia_id,m,doc,i.utente_id,titolo FROM unnest(ditte) m ORDER BY m ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS aggiunte=ROW_COUNT;
 RETURN aggiunte;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.archivia_documento(text,bytea,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.archivia_documento(text,bytea,uuid[]) TO agenziapro_runtime;
-- Solo riferimenti documentati; niente abbinamenti presunti in base a cliente o importo.
CREATE TABLE agenzia.fatture_ordini (
 fattura_id uuid NOT NULL REFERENCES agenzia.documenti_fatturazione(id),
 ordine_id uuid NOT NULL REFERENCES agenzia.ordini(id),
 PRIMARY KEY(fattura_id,ordine_id)
);
ALTER TABLE agenzia.fatture_ordini ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.fatture_ordini FORCE ROW LEVEL SECURITY;
CREATE POLICY riferimenti_visibili ON agenzia.fatture_ordini FOR SELECT TO agenziapro_runtime
 USING (EXISTS(SELECT FROM agenzia.documenti_fatturazione f JOIN agenzia.ordini o
 ON o.agenzia_id=f.agenzia_id AND o.mandante_id=f.mandante_id AND o.cliente_mandante_id=f.cliente_mandante_id
 WHERE f.id=fattura_id AND o.id=ordine_id));
GRANT SELECT ON agenzia.fatture_ordini TO agenziapro_runtime;
-- Una bozza di modifica riusa l'identificativo dell'ordine: un solo ramo di revisioni per originale.
-- Non vengono aggiornati importi, codici né righe dello storico.
CREATE OR REPLACE FUNCTION agenzia.calcola_bozza(m uuid,d jsonb) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; c agenzia.clienti_mandanti%ROWTYPE; a agenzia.articoli%ROWTYPE;
 l agenzia.listini_annuali%ROWTYPE; r jsonb; reg agenzia.condizioni_riga%ROWTYPE;
 scelta agenzia.condizioni_riga%ROWTYPE; categoria text; n integer; specifica boolean;
 dt date; anno_scelto integer; q numeric; sr numeric; st numeric; manuale numeric;
 netto numeric; minimo numeric; importo numeric; lordo numeric:=0;
 fascia jsonb; valore_fascia numeric; fonte text; etichetta text; righe jsonb:='[]'; risultato jsonb;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_compilare_bozza(i.agenzia_id,m) THEN
  RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR length(d::text)>16000
 OR jsonb_typeof(d->'righe') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'bozza non valida' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(d->'righe') NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'righe non valide' USING ERRCODE='22023'; END IF;
 dt:=(d->>'data_ordine')::date; anno_scelto:=(d->>'anno_listino')::integer;
 IF dt IS NULL OR anno_scelto IS NULL OR anno_scelto NOT BETWEEN 2000 AND 2100 THEN RAISE EXCEPTION 'data o anno mancanti' USING ERRCODE='22023'; END IF;
 SELECT * INTO c FROM agenzia.clienti_mandanti WHERE id=(d->>'cliente_id')::uuid
 AND agenzia_id=i.agenzia_id AND mandante_id=m AND attivo;
 IF NOT FOUND THEN RAISE EXCEPTION 'cliente non disponibile' USING ERRCODE='22023'; END IF;
 SELECT sconto_riga,sconto_testata INTO sr,st FROM agenzia.condizioni_generali
 WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND cliente_id=c.id;
 sr:=coalesce(sr,0); st:=coalesce(st,0);
 FOR r IN SELECT value FROM jsonb_array_elements(d->'righe') LOOP
  SELECT * INTO a FROM agenzia.articoli WHERE id=(r->>'articolo_id')::uuid AND agenzia_id=i.agenzia_id AND mandante_id=m;
  IF NOT FOUND THEN RAISE EXCEPTION 'articolo non disponibile' USING ERRCODE='22023'; END IF;
  SELECT * INTO l FROM agenzia.listini_annuali WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND articolo_id=a.id AND listini_annuali.anno=anno_scelto;
  IF NOT FOUND THEN RAISE EXCEPTION 'listino annuale mancante' USING ERRCODE='P0003'; END IF;
  q:=(r->>'quantita')::numeric; manuale:=(r->>'sconto_manuale')::numeric;
  IF q IS NULL OR q<=0 OR q>=10000000 OR q<>round(q,3) THEN RAISE EXCEPTION 'quantita non valida' USING ERRCODE='22023'; END IF;
  IF manuale IS NOT NULL AND (manuale<0 OR manuale>99.99 OR manuale<>round(manuale,2)) THEN RAISE EXCEPTION 'sconto non valido' USING ERRCODE='22023'; END IF;
  IF manuale IS NOT NULL AND NOT agenzia.puo_leggere(i.agenzia_id,m,'ordini.sconto_manuale') THEN RAISE EXCEPTION 'sconto non autorizzato' USING ERRCODE='42501'; END IF;
  -- Categoria in ordine di priorità. Specifico articolo prima della famiglia.
  netto:=round(l.prezzo*(100-sr)/100,3); fonte:='standard'; etichetta:=sr::text||'%';
  SELECT x INTO fascia FROM agenzia.scaglioni s CROSS JOIN LATERAL jsonb_array_elements(s.fasce) x
   WHERE s.agenzia_id=i.agenzia_id AND s.mandante_id=m AND s.cliente_id=c.id AND s.articolo_id=a.id
   AND (x->>'soglia')::numeric<=q ORDER BY (x->>'soglia')::numeric DESC LIMIT 1;
  IF FOUND THEN
   fonte:='quantita'; valore_fascia:=(fascia->>'valore')::numeric;
   etichetta:='Da '||(fascia->>'soglia')||' '||l.um||': ';
   IF fascia->>'tipo'='netto' THEN
    netto:=valore_fascia; etichetta:=etichetta||netto::text||' EUR netti';
   ELSIF fascia->>'tipo'='sconto' THEN
    netto:=round(l.prezzo*(100-valore_fascia)/100,3); etichetta:=etichetta||valore_fascia::text||'% su listino';
   ELSE
    netto:=round(netto*(100-valore_fascia)/100,3); etichetta:=etichetta||sr::text||'% + '||valore_fascia::text||'% extra';
   END IF;
  ELSE
  FOREACH categoria IN ARRAY ARRAY['netto','promo','speciale'] LOOP
   n:=0; specifica:=false;
   FOR reg IN SELECT * FROM agenzia.condizioni_riga x
    WHERE x.agenzia_id=i.agenzia_id AND x.mandante_id=m
      AND (x.cliente_id=c.id OR (x.cliente_id IS NULL AND categoria='promo'))
      AND (x.articolo_id=a.id OR (x.articolo_id IS NULL AND x.famiglia=a.famiglia))
      AND (x.dal IS NULL OR x.dal<=dt) AND (x.al IS NULL OR x.al>=dt)
      AND (x.soglia IS NULL OR x.soglia<=q)
      AND (x.tipo=categoria OR (categoria IN ('promo','speciale') AND x.tipo LIKE categoria||'_%'))
    ORDER BY (x.articolo_id IS NOT NULL) DESC,x.id
   LOOP
    IF n=0 THEN scelta:=reg; specifica:=reg.articolo_id IS NOT NULL; n:=1;
    ELSIF (reg.articolo_id IS NOT NULL)=specifica THEN n:=n+1; END IF;
   END LOOP;
   IF n>1 THEN RAISE EXCEPTION 'condizioni sovrapposte' USING ERRCODE='P0004'; END IF;
   IF n=1 THEN
    fonte:=categoria;
    IF scelta.tipo='promo_pct' THEN
     IF sr+scelta.valore>100 THEN RAISE EXCEPTION 'sconto promo oltre 100' USING ERRCODE='P0004'; END IF;
     netto:=round(l.prezzo*(100-sr-scelta.valore)/100,3);
     etichetta:='Promo '||sr::text||'% + '||scelta.valore::text||'% (additivi)';
    ELSIF scelta.tipo='speciale_pct' THEN
     netto:=round(netto*(100-scelta.valore)/100,3);
     etichetta:=sr::text||'% + '||scelta.valore::text||'% (sequenziali)';
    ELSE netto:=scelta.valore; etichetta:=CASE WHEN categoria='promo' THEN 'Prezzo promo' ELSE 'Prezzo netto concordato' END;
    END IF;
    EXIT;
   END IF;
  END LOOP;
  END IF;
  IF manuale IS NOT NULL THEN netto:=round(l.prezzo*(100-manuale)/100,3); fonte:='manuale'; etichetta:=manuale::text||'% (manuale)'; END IF;
  SELECT max(valore) INTO minimo FROM agenzia.condizioni_riga x WHERE x.agenzia_id=i.agenzia_id AND x.mandante_id=m
   AND x.cliente_id=c.id AND x.articolo_id=a.id AND x.tipo='minima'
   AND (x.dal IS NULL OR x.dal<=dt) AND (x.al IS NULL OR x.al>=dt);
  importo:=round(netto*q,2); lordo:=lordo+importo;
  righe:=righe||jsonb_build_array(jsonb_build_object('articolo_id',a.id,'codice',a.codice,'descrizione',a.descrizione,'um',l.um,
   'quantita',q,'listino',l.prezzo,'netto',netto,'importo',importo,'fonte',fonte,'sconto',etichetta,'minima',minimo,'sotto_minima',coalesce(q<minimo,false)));
 END LOOP;
 risultato:=jsonb_build_object('cliente',jsonb_build_object('codice',c.codice_cliente,'nome',c.ragione_sociale,'indirizzo',c.indirizzo,'cap',c.cap,'citta',c.citta,'provincia',c.provincia,'pagamento',c.pagamento),
 'righe',righe,'lordo',lordo,'sconto_testata',st,'imponibile',round(lordo*(100-st)/100,2),
 'minime_rispettate',NOT EXISTS(SELECT 1 FROM jsonb_array_elements(righe) x WHERE (x->>'sotto_minima')::boolean));
 RETURN risultato||jsonb_build_object('versione_calcolo',md5(d::text||risultato::text));
END;
$$;
COMMIT;
