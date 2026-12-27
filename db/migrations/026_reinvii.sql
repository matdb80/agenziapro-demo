BEGIN;
ALTER TABLE agenzia.invio_email ADD COLUMN IF NOT EXISTS impronta text,
 ADD COLUMN IF NOT EXISTS reinvio_di uuid REFERENCES agenzia.invio_email(id);
CREATE INDEX IF NOT EXISTS invio_email_recenti ON agenzia.invio_email
 (mandante_id,lower(destinatario),istante DESC);
COMMIT;
