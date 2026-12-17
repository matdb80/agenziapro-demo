BEGIN;
-- Conserva ID, codici sorgente, nomi, autorizzazioni e collegamenti preesistenti.
ALTER TABLE agenzia.mandanti
 ADD COLUMN revisione integer NOT NULL DEFAULT 1 CHECK(revisione>0),
 ADD COLUMN attiva boolean NOT NULL DEFAULT true,
 ADD COLUMN partita_iva text NOT NULL DEFAULT '' CHECK(partita_iva='' OR partita_iva ~ '^[0-9]{11}$'),
 ADD COLUMN email_ordini text NOT NULL DEFAULT '',
 ADD COLUMN recapiti jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(recapiti)='object');
CREATE UNIQUE INDEX mandanti_sigla ON agenzia.mandanti(agenzia_id,upper(btrim(codice)));
CREATE UNIQUE INDEX mandanti_denominazione ON agenzia.mandanti(agenzia_id,lower(regexp_replace(btrim(nome),'[[:space:]]+',' ','g')));
CREATE UNIQUE INDEX mandanti_iva ON agenzia.mandanti(agenzia_id,partita_iva) WHERE partita_iva<>'';

-- In collaudo il profilo gestionale richiede tutti i sei permessi sulla STESSA ditta.
-- Non aggregare privilegi di ditte diverse. Controllare anche in caso di revoca.
CREATE FUNCTION agenzia.gestisce_mandante(m uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT EXISTS(
  SELECT FROM agenzia.identita_corrente() i JOIN agenzia.abilitazioni b
   ON (b.agenzia_id,b.utente_id)=(i.agenzia_id,i.utente_id)
  WHERE (m IS NULL OR b.mandante_id=m) AND b.privilegio IN
   ('ordini.leggi','ordini.bozze','ordini.sconto_manuale','clienti.leggi','clienti.scrivi','articoli.leggi')
  GROUP BY b.mandante_id HAVING count(*)=6
 )
$$;
CREATE FUNCTION agenzia.elenco_mandanti()
 RETURNS TABLE(id uuid,nome text,codice text,attiva boolean,gestisci boolean,ordini boolean,fatture boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT m.id,m.nome,m.codice,m.attiva,agenzia.gestisce_mandante(m.id),c.ordini,c.fatture
 FROM agenzia.mandanti_correnti() c JOIN agenzia.mandanti m ON m.id=c.id
$$;
CREATE FUNCTION agenzia.scheda_mandante(m uuid) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT jsonb_build_object('id',d.id,'revisione',d.revisione,
  'dati',d.recapiti||jsonb_build_object('nome',d.nome,'codice',d.codice,'attiva',d.attiva,
    'partita_iva',d.partita_iva,'email_ordini',d.email_ordini))
 FROM agenzia.mandanti d
 WHERE d.id=m AND agenzia.gestisce_mandante(d.id)
$$;
CREATE FUNCTION agenzia.salva_mandante(m uuid,rev integer,d jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; sigla text; versione integer; progressivo bigint; extra jsonb; nuova boolean := m IS NULL;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.gestisce_mandante(m) THEN
  RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501';
 END IF;
 IF nuova<>(rev IS NULL) OR jsonb_typeof(d) IS DISTINCT FROM 'object'
  OR jsonb_typeof(d->'attiva') IS DISTINCT FROM 'boolean'
  OR NOT (d ?& ARRAY['nome','codice','partita_iva','email_ordini','settore','codice_fiscale','indirizzo','cap',
      'citta','provincia','referente','telefono','email','pec','sdi','porto','pagamento','note'])
  OR EXISTS(SELECT FROM jsonb_each(d-'attiva') WHERE jsonb_typeof(value)<>'string')
  OR (SELECT count(*) FROM jsonb_object_keys(d))<>19
  OR length(d->>'nome') NOT BETWEEN 1 AND 180 OR d->>'nome' !~ '[^[:space:]]'
  OR d->>'partita_iva' !~ '^[0-9]{11}$'
  OR length(d->>'email_ordini')>254 OR d->>'email_ordini' !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  OR length(d::text)>9000 THEN
  RAISE EXCEPTION 'dati non validi' USING ERRCODE='22023';
 END IF;
 extra=d-ARRAY['nome','codice','attiva','partita_iva','email_ordini'];
 IF nuova THEN
  -- Serializza il progressivo solo nella propria agenzia.
  PERFORM 1 FROM agenzia.agenzie WHERE id=i.agenzia_id FOR UPDATE;
  sigla=upper(btrim(d->>'codice'));
  IF sigla='' THEN
   SELECT coalesce(max(substring(codice from 2)::bigint),0)+1 INTO progressivo
    FROM agenzia.mandanti WHERE agenzia_id=i.agenzia_id AND codice ~ '^[Mm][0-9]{1,14}$';
   sigla='M'||lpad(progressivo::text,greatest(4,length(progressivo::text)),'0');
  END IF;
  IF sigla !~ '^[A-Z0-9][A-Z0-9._/-]{0,29}$' THEN RAISE EXCEPTION 'sigla non valida' USING ERRCODE='22023'; END IF;
  INSERT INTO agenzia.mandanti(agenzia_id,codice,nome,partita_iva,email_ordini,attiva,recapiti)
   VALUES(i.agenzia_id,sigla,btrim(d->>'nome'),d->>'partita_iva',d->>'email_ordini',(d->>'attiva')::boolean,extra)
   RETURNING id,revisione INTO m,versione;
  -- Solo il creatore. Nessuna copia di clienti, documenti o altri utenti.
  INSERT INTO agenzia.abilitazioni(agenzia_id,utente_id,mandante_id,privilegio)
   SELECT DISTINCT i.agenzia_id,i.utente_id,m,b.privilegio FROM agenzia.abilitazioni b
   WHERE b.agenzia_id=i.agenzia_id AND b.utente_id=i.utente_id AND agenzia.gestisce_mandante(b.mandante_id)
    AND b.privilegio IN ('ordini.leggi','fatture.leggi','ordini.bozze','ordini.sconto_manuale','clienti.leggi','clienti.scrivi','articoli.leggi');
 ELSE
  SELECT codice,revisione INTO sigla,versione FROM agenzia.mandanti WHERE id=m AND agenzia_id=i.agenzia_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'mandante non trovata' USING ERRCODE='P0002'; END IF;
  IF rev<>versione THEN RAISE EXCEPTION 'revisione superata' USING ERRCODE='40001'; END IF;
  IF sigla<>d->>'codice' THEN RAISE EXCEPTION 'codice immutabile' USING ERRCODE='22023'; END IF;
  UPDATE agenzia.mandanti SET nome=btrim(d->>'nome'),partita_iva=d->>'partita_iva',email_ordini=d->>'email_ordini',
   attiva=(d->>'attiva')::boolean,recapiti=extra,revisione=revisione+1
   WHERE id=m AND agenzia_id=i.agenzia_id RETURNING revisione INTO versione;
 END IF;
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id,dettagli)
  VALUES(i.agenzia_id,i.utente_id,CASE WHEN nuova THEN 'mandante.crea' ELSE 'mandante.modifica' END,m,
    jsonb_build_object('revisione',versione,'attiva',d->'attiva'));
 RETURN m;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.gestisce_mandante(uuid),agenzia.elenco_mandanti(),
 agenzia.scheda_mandante(uuid),agenzia.salva_mandante(uuid,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.elenco_mandanti(),agenzia.scheda_mandante(uuid),
 agenzia.salva_mandante(uuid,integer,jsonb) TO agenziapro_runtime;
-- Sospensione: conserva gli archivi consultabili, blocca le nuove scritture di ordini.
CREATE OR REPLACE FUNCTION agenzia.puo_compilare_bozza(a uuid,m uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT agenzia.puo_leggere(a,m,'ordini.leggi') AND agenzia.puo_leggere(a,m,'ordini.bozze')
 AND agenzia.puo_leggere(a,m,'clienti.leggi') AND agenzia.puo_leggere(a,m,'articoli.leggi')
 AND EXISTS(SELECT FROM agenzia.mandanti d WHERE d.agenzia_id=a AND d.id=m AND d.attiva)
$$;
COMMIT;
