-- Come in 009, stessi permessi e regole commerciali. Il limite vale solo
-- per la nuova bozza, mai per la consultazione delle righe dello storico.
BEGIN;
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
