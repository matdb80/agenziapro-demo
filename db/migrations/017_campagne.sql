BEGIN;
CREATE TABLE agenzia.campagne (
 id uuid PRIMARY KEY, agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL, revisione int NOT NULL CHECK(revisione>0),
 nome text NOT NULL CHECK(length(btrim(nome)) BETWEEN 1 AND 120), dal date NOT NULL, al date NOT NULL CHECK(al>=dal),
 anno int NOT NULL CHECK(anno BETWEEN 2000 AND 2100), stato text NOT NULL CHECK(stato IN ('bozza','attiva','sospesa')),
 provvigione numeric(5,2) CHECK(provvigione BETWEEN 0 AND 100), documento uuid,
 righe jsonb NOT NULL CHECK(jsonb_array_length(righe) BETWEEN 1 AND 500),
 aggiornato_il timestamptz NOT NULL DEFAULT now(), autore uuid NOT NULL,
 UNIQUE(agenzia_id,mandante_id,id),
 FOREIGN KEY(agenzia_id,mandante_id) REFERENCES agenzia.mandanti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,autore) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,mandante_id,documento) REFERENCES agenzia.cartelle_documenti(agenzia_id,mandante_id,documento_id)
);
ALTER TABLE agenzia.campagne ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON agenzia.campagne FROM PUBLIC,agenziapro_runtime;
CREATE POLICY leggi_campagne ON agenzia.campagne FOR SELECT TO agenziapro_runtime
 USING(agenzia.puo_leggere(agenzia_id,mandante_id,'articoli.leggi') AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi'));
GRANT SELECT ON agenzia.campagne TO agenziapro_runtime;
ALTER TABLE agenzia.condizioni_riga ADD COLUMN campagna_id uuid,
 ADD FOREIGN KEY (agenzia_id,mandante_id,campagna_id) REFERENCES agenzia.campagne(agenzia_id,mandante_id,id);
CREATE INDEX condizioni_campagna ON agenzia.condizioni_riga(campagna_id) WHERE campagna_id IS NOT NULL;
ALTER TABLE agenzia.invio_email ADD COLUMN campagna_id uuid,
 ADD FOREIGN KEY (agenzia_id,mandante_id,campagna_id) REFERENCES agenzia.campagne(agenzia_id,mandante_id,id);
CREATE INDEX invii_campagna ON agenzia.invio_email(campagna_id,cliente_id) WHERE campagna_id IS NOT NULL;
CREATE TABLE agenzia.contatti_promo (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),agenzia_id uuid NOT NULL,mandante_id uuid NOT NULL,
 campagna_id uuid NOT NULL,cliente_id uuid NOT NULL,utente_id uuid NOT NULL,
 esito text NOT NULL CHECK(esito IN ('Chiamato','Interessato','Richiamare','Non interessato','Visitato')),
 istante timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(agenzia_id,mandante_id,campagna_id) REFERENCES agenzia.campagne(agenzia_id,mandante_id,id),
 FOREIGN KEY(agenzia_id,mandante_id,cliente_id) REFERENCES agenzia.clienti_mandanti(agenzia_id,mandante_id,id),
 FOREIGN KEY(agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id)
);
CREATE INDEX contatti_per_campagna ON agenzia.contatti_promo(campagna_id,cliente_id);
ALTER TABLE agenzia.contatti_promo ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.contatti_promo FORCE ROW LEVEL SECURITY;
CREATE POLICY vedi_contatti ON agenzia.contatti_promo FOR SELECT TO agenziapro_runtime
 USING(agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi') AND agenzia.puo_leggere(agenzia_id,mandante_id,'articoli.leggi'));
CREATE POLICY registra_contatti ON agenzia.contatti_promo FOR INSERT TO agenziapro_runtime
 WITH CHECK(utente_id=(SELECT utente_id FROM agenzia.identita_corrente()) AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi')
 AND agenzia.puo_leggere(agenzia_id,mandante_id,'articoli.leggi') AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.scrivi'));
GRANT SELECT, INSERT ON agenzia.contatti_promo TO agenziapro_runtime;

-- L'anteprima non scrive. Al salvataggio ripete tutti i controlli sotto lock.
CREATE FUNCTION agenzia.verifica_campagna(m uuid,d jsonb,salva boolean) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; k uuid:=(d->>'id')::uuid; rev int:=(d->>'revisione')::int; doc uuid:=(d->>'documento')::uuid;
 inizio date:=(d->>'dal')::date; fine date:=(d->>'al')::date; ann int:=(d->>'anno')::int;
 stato_nuovo text:=d->>'stato'; validi boolean; righe_ok jsonb; esito jsonb; oldrev int;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT coalesce(agenzia.puo_leggere(i.agenzia_id,m,'clienti.leggi')
  AND agenzia.puo_leggere(i.agenzia_id,m,'articoli.leggi')
  AND agenzia.puo_leggere(i.agenzia_id,m,'clienti.scrivi') AND agenzia.puo_leggere(i.agenzia_id,m,'ordini.sconto_manuale'),false)
  OR NOT EXISTS(SELECT FROM agenzia.mandanti WHERE agenzia_id=i.agenzia_id AND id=m AND attiva)
 THEN RAISE EXCEPTION 'accesso' USING ERRCODE='42501'; END IF;
 IF k IS NULL OR rev IS NULL OR rev<0 OR coalesce(length(btrim(d->>'nome')),0) NOT BETWEEN 1 AND 120
  OR inizio IS NULL OR fine IS NULL OR fine<inizio OR ann IS NULL OR ann NOT BETWEEN 2000 AND 2100
  OR coalesce(stato_nuovo,'') NOT IN ('bozza','attiva','sospesa')
  OR jsonb_typeof(d->'righe') IS DISTINCT FROM 'array' OR jsonb_array_length(d->'righe') NOT BETWEEN 1 AND 500
  OR (doc IS NOT NULL AND NOT EXISTS(SELECT FROM agenzia.cartelle_documenti WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND documento_id=doc))
 THEN RAISE EXCEPTION 'dati' USING ERRCODE='22023'; END IF;
 IF salva THEN PERFORM pg_advisory_xact_lock(hashtextextended('promo:'||m::text,0)); END IF;
 SELECT revisione INTO oldrev FROM agenzia.campagne WHERE id=k AND agenzia_id=i.agenzia_id AND mandante_id=m;
 IF coalesce(oldrev,0)<>rev THEN RAISE EXCEPTION 'revisione' USING ERRCODE='40001'; END IF;
 WITH dati AS (
  SELECT n,x->>'codice' AS codice,x->>'tipo' AS tipo,(x->>'soglia')::numeric AS soglia,
   (x->>'valore')::numeric AS valore,(x->>'listino')::numeric AS atteso
  FROM jsonb_array_elements(d->'righe') WITH ORDINALITY AS t(x,n)
 ), v AS (
  SELECT b.*,a.id articolo,a.descrizione,l.prezzo,l.um,
   count(*) OVER(PARTITION BY b.codice,coalesce(b.soglia,0)) AS duplicati,
   lag(b.valore) OVER(PARTITION BY b.codice ORDER BY b.soglia NULLS FIRST,b.n) AS precedente,
   min(b.tipo) OVER(PARTITION BY b.codice)<>max(b.tipo) OVER(PARTITION BY b.codice) AS misto,
   EXISTS(SELECT FROM agenzia.condizioni_riga r WHERE r.agenzia_id=i.agenzia_id AND r.mandante_id=m
    AND r.articolo_id=a.id AND r.tipo IN ('promo_pct','promo_netto') AND r.campagna_id IS DISTINCT FROM k
    AND r.dal<=fine AND r.al>=inizio) AS conflitto
  FROM dati b LEFT JOIN agenzia.articoli a ON a.agenzia_id=i.agenzia_id AND a.mandante_id=m AND a.codice=b.codice
  LEFT JOIN agenzia.listini_annuali l ON l.agenzia_id=i.agenzia_id AND l.mandante_id=m AND l.articolo_id=a.id AND l.anno=ann
 ), verifica AS (
  SELECT v.*,CASE WHEN articolo IS NULL THEN 'Codice non trovato'
    WHEN prezzo IS NULL OR prezzo<=0 THEN 'Listino assente o nullo'
    WHEN atteso IS NOT NULL AND atteso<>prezzo THEN 'Listino diverso dal catalogo'
    WHEN coalesce(tipo,'') NOT IN ('netto','extra') OR valore IS NULL OR valore<=0 OR valore>=10000000 OR valore<>round(valore,3)
     OR (tipo='extra' AND (valore>99.99 OR valore<>round(valore,2))) THEN 'Valore non valido'
    WHEN soglia IS NOT NULL AND (soglia<=0 OR soglia>9999999 OR soglia<>round(soglia,3)) THEN 'Soglia non valida'
    WHEN duplicati>1 THEN 'Soglia duplicata'
    WHEN misto THEN 'Usa lo stesso tipo per le soglie del codice'
    WHEN tipo='netto' AND valore>=prezzo THEN 'Netto uguale o superiore al listino'
    WHEN (tipo='netto' AND valore>=precedente) OR (tipo='extra' AND valore<=precedente) THEN 'La soglia successiva deve migliorare il prezzo'
    WHEN conflitto AND stato_nuovo='attiva' THEN 'Promo già attiva nello stesso periodo'
   END AS errore FROM v
 ), sconti AS MATERIALIZED (
  SELECT coalesce(g.sconto_riga,0) sr,count(*) nclienti
  FROM agenzia.clienti_mandanti c LEFT JOIN agenzia.condizioni_generali g
   ON (g.agenzia_id,g.mandante_id,g.cliente_id)=(c.agenzia_id,c.mandante_id,c.id)
  WHERE c.agenzia_id=i.agenzia_id AND c.mandante_id=m AND c.attivo GROUP BY 1
 )
 SELECT bool_and(errore IS NULL),
  jsonb_agg(jsonb_build_object('codice',codice,'descrizione',descrizione,'um',um,'listino',prezzo,'tipo',tipo,'soglia',soglia,'valore',valore) ORDER BY n),
  jsonb_agg(jsonb_build_object('descrizione',descrizione,'um',um,'prezzo',prezzo,'errore',errore,'conflitto',conflitto,
    'clienti',(SELECT coalesce(sum(nclienti),0) FROM sconti),
    'esclusi',(SELECT coalesce(sum(nclienti),0) FROM sconti
     WHERE CASE WHEN tipo='netto' THEN valore>=round(prezzo*(100-sr)/100,3)
       ELSE round(prezzo*(100-sr-valore)/100,3)<=0 OR round(prezzo*(100-sr-valore)/100,3)>=round(prezzo*(100-sr)/100,3) END)) ORDER BY n)
 INTO validi,righe_ok,esito FROM verifica;
 IF salva AND validi THEN
  IF rev=0 THEN
   INSERT INTO agenzia.campagne(id,agenzia_id,mandante_id,revisione,nome,dal,al,anno,stato,provvigione,documento,righe,autore)
    VALUES(k,i.agenzia_id,m,1,btrim(d->>'nome'),inizio,fine,ann,stato_nuovo,(d->>'provvigione')::numeric,doc,righe_ok,i.utente_id);
  ELSE
   UPDATE agenzia.campagne SET revisione=rev+1,nome=btrim(d->>'nome'),dal=inizio,al=fine,anno=ann,stato=stato_nuovo,
    provvigione=(d->>'provvigione')::numeric,documento=doc,righe=righe_ok,autore=i.utente_id,aggiornato_il=now()
    WHERE id=k AND agenzia_id=i.agenzia_id AND mandante_id=m AND revisione=rev;
   IF NOT FOUND THEN RAISE EXCEPTION 'revisione' USING ERRCODE='40001'; END IF;
  END IF;
  DELETE FROM agenzia.condizioni_riga WHERE agenzia_id=i.agenzia_id AND mandante_id=m AND campagna_id=k;
  IF stato_nuovo='attiva' THEN
   INSERT INTO agenzia.condizioni_riga(agenzia_id,mandante_id,articolo_id,tipo,soglia,valore,dal,al,campagna_id)
   SELECT i.agenzia_id,m,a.id,CASE x->>'tipo' WHEN 'netto' THEN 'promo_netto' ELSE 'promo_pct' END,
    (x->>'soglia')::numeric,(x->>'valore')::numeric,inizio,fine,k FROM jsonb_array_elements(righe_ok) x
    JOIN agenzia.articoli a ON a.agenzia_id=i.agenzia_id AND a.mandante_id=m AND a.codice=x->>'codice';
  END IF;
 END IF;
 RETURN jsonb_build_object('ok',validi,'controlli',esito,'salvata',salva AND validi);
END $$;
REVOKE ALL ON FUNCTION agenzia.verifica_campagna(uuid,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.verifica_campagna(uuid,jsonb,boolean) TO agenziapro_runtime;

CREATE FUNCTION agenzia.calcola_con_promo(m uuid,d jsonb,consiglia boolean) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; c agenzia.clienti_mandanti%ROWTYPE; a agenzia.articoli%ROWTYPE;
 l agenzia.listini_annuali%ROWTYPE; r jsonb; reg agenzia.condizioni_riga%ROWTYPE;
 scelta agenzia.condizioni_riga%ROWTYPE; categoria text; n integer; specifica boolean;
 dt date; anno_scelto integer; q numeric; sr numeric; st numeric; manuale numeric;
 netto numeric; minimo numeric; importo numeric; lordo numeric:=0;
 fascia jsonb; valore_fascia numeric; fonte text; etichetta text; righe jsonb:='[]'; risultato jsonb;
 offerta record; prossima numeric; confronto jsonb; info jsonb; proposta numeric; beneficio numeric;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.puo_compilare_bozza(i.agenzia_id,m) THEN
  RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR octet_length(d::text)>114688
 OR jsonb_typeof(d->'righe') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'bozza non valida' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(d->'righe') NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'righe non valide' USING ERRCODE='22023'; END IF;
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
    WHERE x.agenzia_id=i.agenzia_id AND x.mandante_id=m AND x.campagna_id IS NULL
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
  -- Le campagne gestite non sovrascrivono netti, particolarità o sconti manuali.
  info:=NULL;
  SELECT x.campagna_id,x.tipo,x.valore,x.soglia,h.nome,h.al,h.revisione INTO offerta
   FROM agenzia.condizioni_riga x JOIN agenzia.campagne h ON h.id=x.campagna_id
   WHERE x.agenzia_id=i.agenzia_id AND x.mandante_id=m AND x.articolo_id=a.id
    AND dt BETWEEN x.dal AND x.al AND (x.soglia IS NULL OR x.soglia<=q)
   ORDER BY x.soglia DESC NULLS LAST LIMIT 1;
  IF FOUND THEN
   proposta:=CASE WHEN offerta.tipo='promo_netto' THEN offerta.valore
     ELSE round(l.prezzo*(100-sr-offerta.valore)/100,3) END;
   beneficio:=netto-proposta;
   info:=jsonb_build_object('id',offerta.campagna_id,'revisione',offerta.revisione,'nome',offerta.nome,'al',offerta.al,
     'soglia',offerta.soglia,'ordinario',netto,'prezzo',CASE WHEN proposta>0 THEN proposta END);
   IF fonte IN ('standard','speciale','promo') AND beneficio>0 AND proposta>0 THEN
    info:=info||jsonb_build_object('applicata',true,'risparmio',round(netto*q,2)-round(proposta*q,2));
    netto:=proposta; fonte:='promo';
    etichetta:=CASE WHEN offerta.tipo='promo_netto' THEN 'Prezzo promo' ELSE 'Promo '||sr::text||'% + '||offerta.valore::text||'% (additivi)' END;
   ELSE
    info:=info||jsonb_build_object('applicata',false,'motivo',CASE
     WHEN fonte IN ('netto','quantita','manuale') THEN 'Condizione prioritaria'
     WHEN proposta<=0 THEN 'Sconto incompatibile' ELSE 'Prezzo abituale più conveniente o uguale' END);
   END IF;
  END IF;
  IF consiglia AND manuale IS NULL THEN
   SELECT min(x.soglia) INTO prossima FROM agenzia.condizioni_riga x
    WHERE x.agenzia_id=i.agenzia_id AND x.mandante_id=m AND x.articolo_id=a.id
     AND x.campagna_id IS NOT NULL AND dt BETWEEN x.dal AND x.al AND x.soglia>q;
   IF prossima IS NOT NULL THEN
    -- Stesso motore alla soglia, inclusi eventuali nuovi scaglioni cliente.
    confronto:=agenzia.calcola_con_promo(m,jsonb_set(d,'{righe}',jsonb_build_array(
     jsonb_set(r,'{quantita}',to_jsonb(prossima)))),false)->'righe'->0;
    IF (confronto#>>'{promo,applicata}')::boolean AND (confronto->>'netto')::numeric<netto THEN
     info:=coalesce(info,'{}'::jsonb)||jsonb_build_object('prossima',jsonb_build_object(
      'nome',confronto#>>'{promo,nome}','quantita',prossima,'mancano',prossima-q,
      'netto',confronto->'netto','importo',confronto->'importo','delta',(confronto->>'importo')::numeric-round(netto*q,2)));
    END IF;
   END IF;
  END IF;
  importo:=round(netto*q,2); lordo:=lordo+importo;
  righe:=righe||jsonb_build_array(jsonb_build_object('articolo_id',a.id,'codice',a.codice,'descrizione',a.descrizione,'um',l.um,
   'quantita',q,'listino',l.prezzo,'netto',netto,'importo',importo,'fonte',fonte,'sconto',etichetta,'minima',minimo,'sotto_minima',coalesce(q<minimo,false))||CASE WHEN info IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('promo',info) END);
 END LOOP;
 risultato:=jsonb_build_object('cliente',jsonb_build_object('codice',c.codice_cliente,'nome',c.ragione_sociale,'indirizzo',c.indirizzo,'cap',c.cap,'citta',c.citta,'provincia',c.provincia,'pagamento',c.pagamento),
 'righe',righe,'lordo',lordo,'sconto_testata',st,'imponibile',round(lordo*(100-st)/100,2),
 'minime_rispettate',NOT EXISTS(SELECT 1 FROM jsonb_array_elements(righe) x WHERE (x->>'sotto_minima')::boolean));
 RETURN risultato||jsonb_build_object('versione_calcolo',md5(d::text||risultato::text));
END;
$$;

REVOKE ALL ON FUNCTION agenzia.calcola_con_promo(uuid,jsonb,boolean) FROM PUBLIC,agenziapro_runtime;
CREATE OR REPLACE FUNCTION agenzia.calcola_bozza(m uuid,d jsonb) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT agenzia.calcola_con_promo(m,d,true)
$$;
COMMIT;
