BEGIN;
ALTER TABLE agenzia.utenti
 ADD COLUMN profilo text NOT NULL DEFAULT 'agente' CHECK(profilo IN ('agente','agente_admin','backoffice','backoffice_admin')),
 ADD COLUMN versione integer NOT NULL DEFAULT 1 CHECK(versione>0),
 ADD COLUMN email_attesa text;
CREATE UNIQUE INDEX attesa_univoca ON agenzia.utenti(issuer,lower(email_attesa)) WHERE email_attesa IS NOT NULL;

CREATE FUNCTION agenzia.profilo_corrente() RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT u.profilo FROM agenzia.utenti u JOIN agenzia.identita_corrente() i ON i.utente_id=u.id AND i.agenzia_id=u.agenzia_id
 WHERE u.email_attesa IS NULL
$$;
CREATE FUNCTION agenzia.amministratore() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT coalesce(agenzia.profilo_corrente() IN ('agente_admin','backoffice_admin'),false)
$$;

-- Il primo collegamento usa solo il subject autenticato e l'email verificata da Neon.
CREATE FUNCTION agenzia.collega_profilo() RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE iss text:=current_setting('agenziapro.issuer',true); sub text:=current_setting('agenziapro.subject',true); mail text; u agenzia.utenti%ROWTYPE;
BEGIN
 IF sub IS NULL OR iss IS NULL OR to_regclass('neon_auth."user"') IS NULL OR
  EXISTS(SELECT FROM agenzia.utenti WHERE issuer=iss AND subject=sub) THEN RETURN; END IF;
 SELECT lower(n.email) INTO mail FROM neon_auth."user" n WHERE n.id::text=sub AND n."emailVerified" AND NOT coalesce(n.banned,false);
 IF mail IS NULL THEN RETURN; END IF;
 SELECT * INTO u FROM agenzia.utenti WHERE issuer=iss AND lower(email_attesa)=mail AND attivo FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE agenzia.utenti SET subject=sub,email_attesa=NULL,versione=versione+1 WHERE id=u.id;
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id) VALUES(u.agenzia_id,u.id,'utente.collegato',u.id);
END
$$;

CREATE FUNCTION agenzia.elenco_utenti() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF NOT agenzia.amministratore() THEN RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',u.id,'nome',u.nome,'profilo',u.profilo,'attivo',u.attivo,'versione',u.versione,
   'email',coalesce(u.email_attesa,n.email,''),'attesa',u.email_attesa IS NOT NULL,'io',u.id=i.utente_id,
   'modificabile',u.id<>i.utente_id AND NOT EXISTS(SELECT FROM agenzia.abilitazioni p
    WHERE p.utente_id=u.id AND NOT agenzia.puo_leggere(i.agenzia_id,p.mandante_id,p.privilegio)),
   'accessi',coalesce((SELECT jsonb_object_agg(a.mandante_id,a.diritti) FROM
    (SELECT b.mandante_id,jsonb_agg(b.privilegio ORDER BY b.privilegio) AS diritti
     FROM agenzia.abilitazioni b WHERE b.utente_id=u.id AND b.agenzia_id=i.agenzia_id
      AND agenzia.puo_leggere(i.agenzia_id,b.mandante_id,b.privilegio) GROUP BY b.mandante_id) a),'{}'::jsonb)
  ) ORDER BY u.nome,u.id),'[]'::jsonb)
  FROM agenzia.utenti u LEFT JOIN neon_auth."user" n ON n.id::text=u.subject
  WHERE u.agenzia_id=i.agenzia_id AND u.issuer=current_setting('agenziapro.issuer',true));
END
$$;

CREATE FUNCTION agenzia.salva_utente(k uuid,rev integer,persona text,mail text,ruolo text,abilitato boolean,accessi jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE i record; iss text:=current_setting('agenziapro.issuer',true); sub text; nuovo boolean:=k IS NULL; v integer;
BEGIN
 SELECT * INTO i FROM agenzia.identita_corrente();
 IF i.utente_id IS NULL OR NOT agenzia.amministratore() OR k=i.utente_id THEN RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('utenti-'||i.agenzia_id,0));
 IF NOT agenzia.amministratore() THEN RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(accessi) IS DISTINCT FROM 'object' OR (abilitato AND accessi='{}'::jsonb) OR length(btrim(persona)) NOT BETWEEN 1 AND 120
 THEN RAISE EXCEPTION 'dati incompleti' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT FROM jsonb_each(accessi) a CROSS JOIN LATERAL jsonb_array_elements_text(a.value) p
  WHERE NOT agenzia.puo_leggere(i.agenzia_id,a.key::uuid,p.value))
 THEN RAISE EXCEPTION 'permessi non delegabili' USING ERRCODE='42501'; END IF;
 IF nuovo THEN
  IF nullif(btrim(mail),'') IS NULL OR rev IS NOT NULL THEN RAISE EXCEPTION 'email richiesta' USING ERRCODE='22023'; END IF;
  mail:=lower(btrim(mail));
  SELECT n.id::text INTO sub FROM neon_auth."user" n WHERE lower(n.email)=mail AND n."emailVerified" AND NOT coalesce(n.banned,false);
  IF EXISTS(SELECT FROM agenzia.utenti u WHERE u.issuer=iss AND (u.subject=sub OR lower(u.email_attesa)=mail))
   THEN RAISE EXCEPTION 'utente presente' USING ERRCODE='23505'; END IF;
  k:=gen_random_uuid();
  INSERT INTO agenzia.utenti(id,agenzia_id,issuer,subject,nome,profilo,attivo,email_attesa)
   VALUES(k,i.agenzia_id,iss,coalesce(sub,'attesa-'||k),persona,ruolo,abilitato,CASE WHEN sub IS NULL THEN mail END);
 ELSE
  SELECT versione INTO v FROM agenzia.utenti WHERE id=k AND agenzia_id=i.agenzia_id AND issuer=iss FOR UPDATE;
  IF NOT FOUND OR mail IS NOT NULL OR EXISTS(SELECT FROM agenzia.abilitazioni p WHERE p.utente_id=k
   AND NOT agenzia.puo_leggere(i.agenzia_id,p.mandante_id,p.privilegio))
   THEN RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
  IF rev IS DISTINCT FROM v THEN RAISE EXCEPTION 'versione superata' USING ERRCODE='40001'; END IF;
  UPDATE agenzia.utenti SET nome=persona,profilo=ruolo,attivo=abilitato,versione=v+1 WHERE id=k;
  DELETE FROM agenzia.abilitazioni WHERE utente_id=k AND agenzia_id=i.agenzia_id;
 END IF;
 INSERT INTO agenzia.abilitazioni(agenzia_id,utente_id,mandante_id,privilegio)
 SELECT i.agenzia_id,k,a.key::uuid,p.value FROM jsonb_each(accessi) a CROSS JOIN LATERAL jsonb_array_elements_text(a.value) p;
 INSERT INTO agenzia.audit(agenzia_id,utente_id,azione,oggetto_id,dettagli)
  VALUES(i.agenzia_id,i.utente_id,CASE WHEN nuovo THEN 'utente.creato' ELSE 'utente.modificato' END,k,
   jsonb_build_object('profilo',ruolo,'attivo',abilitato,'accessi',accessi));
 RETURN k;
END
$$;

CREATE POLICY consulta_promemoria_agenzia ON agenzia.promemoria FOR SELECT TO agenziapro_runtime
 USING((SELECT agenzia.amministratore()) AND agenzia_id=(SELECT agenzia_id FROM agenzia.identita_corrente())
  AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi')
  AND agenzia.puo_leggere(agenzia_id,mandante_id,
   CASE WHEN origine->>'tipo'='articolo' THEN 'articoli.leggi' ELSE 'ordini.leggi' END));

CREATE OR REPLACE FUNCTION agenzia.gestisce_mandante(m uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT agenzia.amministratore() AND EXISTS(
  SELECT FROM agenzia.identita_corrente() i JOIN agenzia.abilitazioni b
   ON (b.agenzia_id,b.utente_id)=(i.agenzia_id,i.utente_id)
  WHERE (m IS NULL OR b.mandante_id=m) AND b.privilegio IN
   ('ordini.leggi','ordini.bozze','ordini.sconto_manuale','clienti.leggi','clienti.scrivi','articoli.leggi')
  GROUP BY b.mandante_id HAVING count(*)=6
 )
$$;
REVOKE ALL ON FUNCTION agenzia.amministratore(),agenzia.profilo_corrente(),agenzia.collega_profilo(),agenzia.elenco_utenti(),
 agenzia.salva_utente(uuid,integer,text,text,text,boolean,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.amministratore(),agenzia.profilo_corrente(),agenzia.collega_profilo(),agenzia.elenco_utenti(),
 agenzia.salva_utente(uuid,integer,text,text,text,boolean,jsonb) TO agenziapro_runtime;
COMMIT;
