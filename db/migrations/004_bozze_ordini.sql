BEGIN;
ALTER TABLE agenzia.abilitazioni ADD CHECK (privilegio IN
 ('ordini.leggi','fatture.leggi','clienti.leggi','clienti.scrivi','articoli.leggi','ordini.bozze','ordini.sconto_manuale'));
ALTER TABLE agenzia.abilitazioni DROP CONSTRAINT abilitazioni_privilegio_check1;

-- Listini e condizioni di collaudo: non sono un mapping FileMaker.
CREATE TABLE agenzia.listini_annuali (
 agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL, articolo_id uuid NOT NULL,
 anno integer NOT NULL CHECK(anno BETWEEN 2000 AND 2100),
 prezzo numeric(15,3) NOT NULL CHECK(prezzo >= 0 AND prezzo < 10000000),
 um text NOT NULL CHECK(btrim(um)<>'' AND length(um)<=20),
 PRIMARY KEY(agenzia_id,mandante_id,articolo_id,anno),
 FOREIGN KEY(agenzia_id,mandante_id,articolo_id) REFERENCES agenzia.articoli(agenzia_id,mandante_id,id)
);
CREATE TABLE agenzia.condizioni_generali (
 agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,cliente_id uuid NOT NULL,
 sconto_riga numeric(5,2) NOT NULL DEFAULT 0 CHECK(sconto_riga BETWEEN 0 AND 99.99),
 sconto_testata numeric(5,2) NOT NULL DEFAULT 0 CHECK(sconto_testata BETWEEN 0 AND 99.99),
 PRIMARY KEY(agenzia_id,mandante_id,cliente_id),
 FOREIGN KEY(agenzia_id,mandante_id,cliente_id) REFERENCES agenzia.clienti_mandanti(agenzia_id,mandante_id,id)
);
CREATE TABLE agenzia.condizioni_riga (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,
 cliente_id uuid,articolo_id uuid,famiglia text,
 tipo text NOT NULL CHECK(tipo IN ('netto','speciale_pct','speciale_netto','minima','promo_pct','promo_netto')),
 valore numeric(15,3) NOT NULL CHECK(valore >= 0 AND valore < 10000000),
 dal date,al date,soglia numeric(15,3),
 FOREIGN KEY(agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,mandante_id,cliente_id) REFERENCES agenzia.clienti_mandanti(agenzia_id,mandante_id,id),
 FOREIGN KEY(agenzia_id,mandante_id,articolo_id) REFERENCES agenzia.articoli(agenzia_id,mandante_id,id),
 CHECK((articolo_id IS NOT NULL AND famiglia IS NULL) OR (articolo_id IS NULL AND nullif(btrim(famiglia),'') IS NOT NULL)),
 CHECK((tipo LIKE 'promo_%')=(cliente_id IS NULL)),
 CHECK(tipo NOT IN ('netto','minima') OR articolo_id IS NOT NULL),
 CHECK(tipo NOT LIKE '%_pct' OR valore<=99.99),
 CHECK(tipo<>'minima' OR valore>0),
 CHECK(soglia IS NULL OR (tipo LIKE 'promo_%' AND soglia>0 AND soglia<10000000)),
 CHECK(dal IS NULL OR al IS NULL OR dal<=al),
 CHECK(tipo NOT LIKE 'promo_%' OR (dal IS NOT NULL AND al IS NOT NULL))
);
CREATE INDEX condizioni_riga_scope ON agenzia.condizioni_riga(agenzia_id,mandante_id,cliente_id,articolo_id,famiglia);

-- Bozze separate dall'archivio ordini: nessuna numerazione ufficiale né
-- transizione/invio. Le versioni append-only conservano testata, righe e calcoli.
CREATE TABLE agenzia.bozze_ordini (
 id uuid PRIMARY KEY,agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,
 numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 revisione integer NOT NULL CHECK(revisione>0),
 riferimento text NOT NULL,cliente_nome text NOT NULL,data_ordine date NOT NULL,
 imponibile numeric(20,2) NOT NULL CHECK(imponibile>=0 AND imponibile<'Infinity'::numeric),
 aggiornato_il timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id),
 UNIQUE(agenzia_id,mandante_id,id)
);
CREATE TABLE agenzia.revisioni_bozza (
 agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,bozza_id uuid NOT NULL,
 revisione integer NOT NULL CHECK(revisione>0),utente_id uuid NOT NULL,
 istante timestamptz NOT NULL DEFAULT now(),dati jsonb NOT NULL,calcolo jsonb NOT NULL,
 versione_calcolo text NOT NULL,
 PRIMARY KEY(bozza_id,revisione),
 FOREIGN KEY(agenzia_id,mandante_id,bozza_id) REFERENCES agenzia.bozze_ordini(agenzia_id,mandante_id,id),
 FOREIGN KEY(agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id)
);
CREATE INDEX bozze_scope ON agenzia.bozze_ordini(agenzia_id,mandante_id,aggiornato_il DESC,id);
ALTER TABLE agenzia.bozze_ordini ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.bozze_ordini FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_bozze ON agenzia.bozze_ordini FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'ordini.leggi'));
ALTER TABLE agenzia.revisioni_bozza ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.revisioni_bozza FORCE ROW LEVEL SECURITY;
CREATE POLICY lettura_revisioni ON agenzia.revisioni_bozza FOR SELECT TO agenziapro_runtime
 USING (agenzia.puo_leggere(agenzia_id,mandante_id,'ordini.leggi'));
GRANT SELECT ON agenzia.bozze_ordini,agenzia.revisioni_bozza TO agenziapro_runtime;

CREATE FUNCTION agenzia.puo_compilare_bozza(a uuid,m uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT agenzia.puo_leggere(a,m,'ordini.leggi') AND agenzia.puo_leggere(a,m,'ordini.bozze')
 AND agenzia.puo_leggere(a,m,'clienti.leggi') AND agenzia.puo_leggere(a,m,'articoli.leggi')
$$;
REVOKE ALL ON FUNCTION agenzia.puo_compilare_bozza(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.puo_compilare_bozza(uuid,uuid) TO agenziapro_runtime;

CREATE FUNCTION agenzia.calcola_bozza(m uuid,d jsonb) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; c agenzia.clienti_mandanti%ROWTYPE; a agenzia.articoli%ROWTYPE;
 l agenzia.listini_annuali%ROWTYPE; r jsonb; reg agenzia.condizioni_riga%ROWTYPE;
 scelta agenzia.condizioni_riga%ROWTYPE; categoria text; n integer; specifica boolean;
 dt date; anno_scelto integer; q numeric; sr numeric; st numeric; manuale numeric;
 netto numeric; minimo numeric; importo numeric; lordo numeric:=0;
 fonte text; etichetta text; righe jsonb:='[]'; risultato jsonb;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_compilare_bozza(i.agenzia_id,m) THEN
  RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR length(d::text)>16000
 OR jsonb_typeof(d->'righe') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'bozza non valida' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(d->'righe') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'righe non valide' USING ERRCODE='22023'; END IF;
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
REVOKE ALL ON FUNCTION agenzia.calcola_bozza(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.calcola_bozza(uuid,jsonb) TO agenziapro_runtime;

CREATE FUNCTION agenzia.salva_bozza(m uuid,b uuid,rev integer,d jsonb,v text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; p agenzia.bozze_ordini%ROWTYPE; precedente agenzia.revisioni_bozza%ROWTYPE; calc jsonb; nuova integer;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_compilare_bozza(i.agenzia_id,m) THEN RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
 IF b IS NULL OR rev IS NULL OR rev<0 OR rev>=2147483647 OR v IS NULL THEN RAISE EXCEPTION 'bozza non valida' USING ERRCODE='22023'; END IF;
 -- Serializza anche il primo inserimento con lo stesso UUID.
 PERFORM pg_advisory_xact_lock(hashtextextended(b::text,0));
 SELECT * INTO p FROM agenzia.bozze_ordini WHERE id=b AND agenzia_id=i.agenzia_id AND mandante_id=m FOR UPDATE;
 IF FOUND THEN
  IF p.revisione=rev+1 THEN
   SELECT * INTO precedente FROM agenzia.revisioni_bozza WHERE bozza_id=b AND revisione=p.revisione;
   IF precedente.dati=d AND precedente.versione_calcolo=v THEN
    RETURN jsonb_build_object('id',b,'numero',p.numero,'revisione',p.revisione,'calcolo',precedente.calcolo);
   END IF;
  END IF;
  IF p.revisione<>rev THEN RAISE EXCEPTION 'revisione superata' USING ERRCODE='40001'; END IF;
 ELSE
  IF rev<>0 THEN RAISE EXCEPTION 'bozza non trovata' USING ERRCODE='P0002'; END IF;
 END IF;
 calc:=agenzia.calcola_bozza(m,d);
 IF (calc->>'versione_calcolo') IS DISTINCT FROM v THEN RAISE EXCEPTION 'prezzi aggiornati' USING ERRCODE='P0005'; END IF;
 nuova:=rev+1;
 IF rev=0 THEN
  INSERT INTO agenzia.bozze_ordini(id,agenzia_id,mandante_id,revisione,riferimento,cliente_nome,data_ordine,imponibile)
   VALUES(b,i.agenzia_id,m,nuova,coalesce(d->>'riferimento',''),calc->'cliente'->>'nome',(d->>'data_ordine')::date,(calc->>'imponibile')::numeric) RETURNING * INTO p;
 ELSE
  UPDATE agenzia.bozze_ordini SET revisione=nuova,riferimento=coalesce(d->>'riferimento',''),cliente_nome=calc->'cliente'->>'nome',
  data_ordine=(d->>'data_ordine')::date,imponibile=(calc->>'imponibile')::numeric,aggiornato_il=now()
  WHERE id=b AND agenzia_id=i.agenzia_id AND mandante_id=m RETURNING * INTO p;
 END IF;
 INSERT INTO agenzia.revisioni_bozza(agenzia_id,mandante_id,bozza_id,revisione,utente_id,dati,calcolo,versione_calcolo)
 VALUES(i.agenzia_id,m,b,nuova,i.utente_id,d,calc,v);
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id,dettagli)
 VALUES(i.agenzia_id,i.utente_id,CASE WHEN rev=0 THEN 'bozza.creata' ELSE 'bozza.modificata' END,b,
 jsonb_build_object('mandante_id',m,'revisione',nuova,'imponibile',calc->'imponibile'));
 RETURN jsonb_build_object('id',b,'numero',p.numero,'revisione',nuova,'calcolo',calc);
END;
$$;
REVOKE ALL ON FUNCTION agenzia.salva_bozza(uuid,uuid,integer,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.salva_bozza(uuid,uuid,integer,jsonb,text) TO agenziapro_runtime;
COMMIT;
