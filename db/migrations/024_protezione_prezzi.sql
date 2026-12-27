BEGIN;
CREATE OR REPLACE FUNCTION agenzia.salva_scaglioni(m uuid,c uuid,a uuid,rev integer,f jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; r jsonb; q numeric:=0; v numeric; prev jsonb;
 oggi date:=(current_timestamp AT TIME ZONE 'Europe/Rome')::date;
 listino numeric; fam text; sr numeric; base numeric; limite numeric; nuovo numeric; fascia record;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT (agenzia.puo_leggere(i.agenzia_id,m,'clienti.scrivi') AND agenzia.puo_leggere(i.agenzia_id,m,'ordini.sconto_manuale')) THEN
  RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(c::text||a::text,0));
 prev:=agenzia.leggi_scaglioni(m,c,a);
 IF rev IS DISTINCT FROM (prev->>'revisione')::integer THEN RAISE EXCEPTION 'conflitto' USING ERRCODE='40001'; END IF;
 IF jsonb_typeof(f) IS DISTINCT FROM 'array' OR jsonb_array_length(f)>30 THEN RAISE EXCEPTION 'fasce' USING ERRCODE='22023'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(f) LOOP
  IF jsonb_typeof(r->'soglia') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'valore') IS DISTINCT FROM 'number'
  OR coalesce(r->>'tipo','') NOT IN ('netto','sconto','extra') OR r-ARRAY['soglia','valore','tipo']<>'{}'::jsonb
  THEN RAISE EXCEPTION 'formato' USING ERRCODE='22023'; END IF;
  v:=(r->>'valore')::numeric;
  IF (r->>'soglia')::numeric<=q OR v<=0 OR v>=10000000 OR v<>round(v,3)
     OR (r->>'tipo'<>'netto' AND (v>99.99 OR v<>round(v,2))) THEN RAISE EXCEPTION 'valori' USING ERRCODE='22023'; END IF;
  q:=(r->>'soglia')::numeric;
  IF q>9999999 OR q<>round(q,3) THEN RAISE EXCEPTION 'soglia' USING ERRCODE='22023'; END IF;
 END LOOP;
 -- La cancellazione rimane possibile anche quando manca il listino.
 IF jsonb_array_length(f)>0 THEN
  SELECT l.prezzo,ar.famiglia,coalesce(g.sconto_riga,0) INTO listino,fam,sr
  FROM agenzia.articoli ar JOIN agenzia.listini_annuali l
   ON l.agenzia_id=ar.agenzia_id AND l.mandante_id=m AND l.articolo_id=a AND l.anno=extract(year FROM oggi)
  LEFT JOIN agenzia.condizioni_generali g ON g.agenzia_id=ar.agenzia_id AND g.mandante_id=m AND g.cliente_id=c
  WHERE ar.agenzia_id=i.agenzia_id AND ar.mandante_id=m AND ar.id=a;
  base:=round(listino*(100-sr)/100,3);
  IF base IS NULL OR base<=0 THEN RAISE EXCEPTION 'listino non disponibile' USING ERRCODE='P0022'; END IF;
  -- Le condizioni sono costanti tra due soglie. Verificare anche le soglie rimosse.
  IF EXISTS (
    WITH prima AS (
      SELECT (p->>'soglia')::numeric soglia,agenzia.prezzo_fascia(p,listino,base) prezzo
      FROM jsonb_array_elements(prev->'fasce') p
    ), dopo AS (
      SELECT (p->>'soglia')::numeric soglia,agenzia.prezzo_fascia(p,listino,base) prezzo
      FROM jsonb_array_elements(f) p
    )
    SELECT FROM prima p WHERE p.prezzo>0 AND p.prezzo<base AND
      NOT EXISTS(SELECT FROM dopo d WHERE d.soglia<=p.soglia AND d.prezzo>0 AND d.prezzo<=p.prezzo)
  ) THEN RAISE EXCEPTION 'aumento su intervallo esistente' USING ERRCODE='P0024'; END IF;
  limite:=base;
  FOR fascia IN SELECT x,lead((x->>'soglia')::numeric) OVER(ORDER BY ord) successiva
    FROM jsonb_array_elements(f) WITH ORDINALITY AS t(x,ord) ORDER BY ord
  LOOP
   -- Anche le offerte che scattano all'interno di questa fascia vanno rispettate.
   SELECT least(limite,min(CASE
     WHEN x.tipo='speciale_pct' THEN round(base*(100-x.valore)/100,3)
     WHEN x.tipo='promo_pct' THEN round(listino*(100-sr-x.valore)/100,3)
     ELSE x.valore END)) INTO limite
   FROM agenzia.condizioni_riga x
   WHERE x.agenzia_id=i.agenzia_id AND x.mandante_id=m AND (x.cliente_id=c OR x.cliente_id IS NULL)
    AND (x.articolo_id=a OR (x.articolo_id IS NULL AND x.famiglia=fam)) AND x.tipo<>'minima'
    AND (x.dal IS NULL OR x.dal<=oggi) AND (x.al IS NULL OR x.al>=oggi)
    AND (x.soglia IS NULL OR fascia.successiva IS NULL OR x.soglia<fascia.successiva)
    AND (x.tipo NOT IN ('promo_pct','promo_netto') OR
      CASE WHEN x.tipo='promo_pct' THEN round(listino*(100-sr-x.valore)/100,3) ELSE x.valore END>0)
    AND (x.campagna_id IS NULL OR EXISTS (SELECT FROM agenzia.campagne h WHERE h.id=x.campagna_id
      AND h.agenzia_id=i.agenzia_id AND h.mandante_id=m AND h.stato='attiva'
      AND CASE WHEN x.tipo='promo_pct' THEN round(listino*(100-sr-x.valore)/100,3) ELSE x.valore END>0));
   nuovo:=agenzia.prezzo_fascia(fascia.x,listino,base);
   IF nuovo IS NULL OR nuovo<=0 OR nuovo>=limite THEN
    RAISE EXCEPTION 'fascia non migliorativa' USING ERRCODE='P0023';
   END IF;
   IF EXISTS (SELECT FROM jsonb_array_elements(prev->'fasce') p
     WHERE (p->>'soglia')::numeric<=(fascia.x->>'soglia')::numeric
     AND agenzia.prezzo_fascia(p,listino,base) BETWEEN 0.001 AND nuovo-0.001) THEN
    RAISE EXCEPTION 'aumento rispetto alla fascia salvata' USING ERRCODE='P0024';
   END IF;
   limite:=nuovo;
  END LOOP;
 END IF;
 INSERT INTO agenzia.scaglioni VALUES(i.agenzia_id,m,c,a,rev+1,f)
 ON CONFLICT(agenzia_id,mandante_id,cliente_id,articolo_id) DO UPDATE SET revisione=rev+1,fasce=f;
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id,dettagli)
 VALUES(i.agenzia_id,i.utente_id,'scaglioni.salvati',a,jsonb_build_object('mandante_id',m,'cliente_id',c,'prima',prev,'fasce',f));
 RETURN jsonb_build_object('revisione',rev+1,'fasce',f);
END;
$$;

CREATE OR REPLACE FUNCTION agenzia.calcola_con_promo(m uuid,d jsonb,consiglia boolean) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; c agenzia.clienti_mandanti%ROWTYPE; a agenzia.articoli%ROWTYPE;
 l agenzia.listini_annuali%ROWTYPE; r jsonb; reg agenzia.condizioni_riga%ROWTYPE;
 scelta agenzia.condizioni_riga%ROWTYPE; categoria text; n integer; specifica boolean;
 dt date; anno_scelto integer; q numeric; sr numeric; st numeric; manuale numeric;
 netto numeric; minimo numeric; importo numeric; lordo numeric:=0;
 base numeric; candidato numeric; fascia jsonb; valore_fascia numeric; fonte text; etichetta text; righe jsonb:='[]'; risultato jsonb;
 offerta record; prossima numeric; confronto jsonb; info jsonb; avviso text; proposta numeric; beneficio numeric;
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
  base:=netto;
  avviso:=NULL;
  -- Prima il prezzo ordinario, poi il confronto con l'eventuale promo storica.
  FOREACH categoria IN ARRAY ARRAY['netto','speciale','promo'] LOOP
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
    IF categoria='promo' THEN
      proposta:=CASE WHEN scelta.tipo='promo_pct' THEN round(l.prezzo*(100-sr-scelta.valore)/100,3) ELSE scelta.valore END;
      IF proposta>0 AND proposta<least(netto,base) THEN
        netto:=proposta; fonte:='promo';
        etichetta:=CASE WHEN scelta.tipo='promo_pct' THEN 'Promo '||sr::text||'% + '||scelta.valore::text||'% (additivi)' ELSE 'Prezzo promo' END;
      ELSE
        avviso:='Promo storica ignorata: netto nullo o non migliorativo.';
      END IF;
    ELSE
      fonte:=categoria;
      IF scelta.tipo='speciale_pct' THEN
        netto:=round(base*(100-scelta.valore)/100,3);
        etichetta:=sr::text||'% + '||scelta.valore::text||'% (sequenziali)';
      ELSE netto:=scelta.valore; etichetta:='Prezzo netto concordato';
      END IF;
      IF categoria='netto' THEN EXIT; END IF;
    END IF;
   END IF;
  END LOOP;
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
  -- Le fasce importate o diventate sfavorevoli dopo un cambio listino
  -- non devono prevalere sul netto disponibile alla data dell'ordine.
  IF manuale IS NULL THEN
   SELECT x,agenzia.prezzo_fascia(x,l.prezzo,base) INTO fascia,candidato
   FROM agenzia.scaglioni s CROSS JOIN LATERAL jsonb_array_elements(s.fasce) x
   WHERE s.agenzia_id=i.agenzia_id AND s.mandante_id=m AND s.cliente_id=c.id AND s.articolo_id=a.id
    AND (x->>'soglia')::numeric<=q AND agenzia.prezzo_fascia(x,l.prezzo,base)>0
   ORDER BY 2,(x->>'soglia')::numeric LIMIT 1;
   IF candidato<least(base,netto) THEN
    netto:=candidato; fonte:='quantita'; valore_fascia:=(fascia->>'valore')::numeric;
    etichetta:='Da '||(fascia->>'soglia')||' '||l.um||': '||CASE fascia->>'tipo'
     WHEN 'netto' THEN netto::text||' EUR netti'
     WHEN 'sconto' THEN valore_fascia::text||'% su listino'
     ELSE sr::text||'% + '||valore_fascia::text||'% extra' END;
    IF info IS NOT NULL THEN
     info:=(info-'risparmio')||jsonb_build_object('applicata',false,'ordinario',netto,'motivo','Condizione prioritaria');
    END IF;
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
  IF netto IS NULL OR netto<=0 THEN RAISE EXCEPTION 'netto nullo' USING ERRCODE='P0025'; END IF;
  importo:=round(netto*q,2); lordo:=lordo+importo;
  righe:=righe||jsonb_build_array(jsonb_build_object('articolo_id',a.id,'codice',a.codice,'descrizione',a.descrizione,'um',l.um,
   'quantita',q,'listino',l.prezzo,'netto',netto,'importo',importo,'fonte',fonte,'sconto',etichetta,'minima',minimo,'sotto_minima',coalesce(q<minimo,false))||CASE WHEN avviso IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('avviso',avviso) END||CASE WHEN info IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('promo',info) END);
 END LOOP;
 IF round(lordo*(100-st)/100,2)<=0 THEN RAISE EXCEPTION 'imponibile nullo' USING ERRCODE='P0025'; END IF;
 risultato:=jsonb_build_object('cliente',jsonb_build_object('codice',c.codice_cliente,'nome',c.ragione_sociale,'indirizzo',c.indirizzo,'cap',c.cap,'citta',c.citta,'provincia',c.provincia,'pagamento',c.pagamento),
 'righe',righe,'lordo',lordo,'sconto_testata',st,'imponibile',round(lordo*(100-st)/100,2),
 'minime_rispettate',NOT EXISTS(SELECT 1 FROM jsonb_array_elements(righe) x WHERE (x->>'sotto_minima')::boolean));
 RETURN risultato||jsonb_build_object('versione_calcolo',md5(d::text||risultato::text));
END;
$$;
COMMIT;
