BEGIN;
CREATE TABLE agenzia.invio_email (
 id uuid PRIMARY KEY, agenzia_id uuid NOT NULL, mandante_id uuid NOT NULL, cliente_id uuid NOT NULL, utente_id uuid NOT NULL,
 operatore text NOT NULL, cliente_nome text NOT NULL, istante timestamptz NOT NULL DEFAULT now(),
 mittente text NOT NULL, destinatario text NOT NULL, oggetto text NOT NULL, testo text NOT NULL,
 allegati jsonb NOT NULL CHECK(jsonb_typeof(allegati)='array'),
 bozza_id uuid, revisione integer, numero bigint,
 stato text NOT NULL CHECK(stato IN ('simulata','in_corso','accettata','errore','incerto')), ricevuta text,
 CHECK ((bozza_id IS NULL AND revisione IS NULL AND numero IS NULL) OR (bozza_id IS NOT NULL AND revisione IS NOT NULL AND numero IS NOT NULL)),
 FOREIGN KEY(agenzia_id,utente_id) REFERENCES agenzia.utenti(agenzia_id,id),
 FOREIGN KEY(agenzia_id,mandante_id,cliente_id) REFERENCES agenzia.clienti_mandanti(agenzia_id,mandante_id,id),
 FOREIGN KEY(agenzia_id,mandante_id,bozza_id) REFERENCES agenzia.bozze_ordini(agenzia_id,mandante_id,id),
 FOREIGN KEY(bozza_id,revisione) REFERENCES agenzia.revisioni_bozza(bozza_id,revisione)
);
CREATE INDEX registro_mandante ON agenzia.invio_email(agenzia_id,mandante_id,istante DESC);
CREATE INDEX registro_cliente ON agenzia.invio_email(agenzia_id,mandante_id,cliente_id,istante DESC);
ALTER TABLE agenzia.invio_email ENABLE ROW LEVEL SECURITY;
ALTER TABLE agenzia.invio_email FORCE ROW LEVEL SECURITY;
CREATE POLICY consulta_email ON agenzia.invio_email FOR SELECT TO agenziapro_runtime
 USING(agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi') AND
 (bozza_id IS NULL OR agenzia.puo_leggere(agenzia_id,mandante_id,'ordini.leggi')));
CREATE POLICY crea_email ON agenzia.invio_email FOR INSERT TO agenziapro_runtime
 WITH CHECK(stato IN ('simulata','in_corso') AND utente_id=(SELECT utente_id FROM agenzia.identita_corrente()) AND
 agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi') AND
 ((bozza_id IS NULL AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.scrivi')) OR
 (bozza_id IS NOT NULL AND agenzia.puo_compilare_bozza(agenzia_id,mandante_id) AND EXISTS(
 SELECT FROM agenzia.revisioni_bozza r JOIN agenzia.bozze_ordini b ON b.id=r.bozza_id AND b.revisione=r.revisione
 WHERE r.bozza_id=invio_email.bozza_id AND r.revisione=invio_email.revisione AND r.dati->>'cliente_id'=invio_email.cliente_id::text
 AND b.numero=invio_email.numero AND (r.calcolo->>'minime_rispettate')::boolean))));
CREATE POLICY esito_email ON agenzia.invio_email FOR UPDATE TO agenziapro_runtime
 USING(stato='in_corso' AND utente_id=(SELECT utente_id FROM agenzia.identita_corrente()) AND agenzia.puo_leggere(agenzia_id,mandante_id,'clienti.leggi'))
 WITH CHECK(stato IN ('accettata','errore','incerto') AND utente_id=(SELECT utente_id FROM agenzia.identita_corrente()));
GRANT SELECT, INSERT, UPDATE(stato,ricevuta) ON agenzia.invio_email TO agenziapro_runtime;
COMMIT;
