BEGIN;
-- Il logo è facoltativo. Gli elenchi e la scheda precedente restano leggeri.
ALTER TABLE agenzia.mandanti ADD COLUMN logo text
 CHECK (logo IS NULL OR (octet_length(logo)<=410000 AND logo ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'));
CREATE FUNCTION agenzia.scheda_mandante_con_logo(m uuid) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
 SELECT agenzia.scheda_mandante(d.id)||jsonb_build_object('logo',d.logo)
 FROM agenzia.mandanti d
 WHERE d.id=m AND agenzia.gestisce_mandante(d.id)
$$;
CREATE FUNCTION agenzia.salva_mandante_con_logo(m uuid,rev integer,d jsonb,immagine text) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,agenzia AS $$
DECLARE k uuid;
BEGIN
 -- Riusa permessi, controllo revisione, lock e audit della stessa transazione.
 k:=agenzia.salva_mandante(m,rev,d);
 UPDATE agenzia.mandanti SET logo=immagine WHERE id=k AND agenzia.gestisce_mandante(k);
 IF NOT FOUND THEN RAISE EXCEPTION 'accesso negato' USING ERRCODE='42501'; END IF;
 RETURN k;
END;
$$;
REVOKE ALL ON FUNCTION agenzia.scheda_mandante_con_logo(uuid),agenzia.salva_mandante_con_logo(uuid,integer,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION agenzia.scheda_mandante_con_logo(uuid),agenzia.salva_mandante_con_logo(uuid,integer,jsonb,text) TO agenziapro_runtime;
COMMIT;
