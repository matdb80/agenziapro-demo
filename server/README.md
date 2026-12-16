# Backend fase A — non pubblicato

Prima API in sola lettura, con autorizzazione lato PostgreSQL per agenzia e
mandante. Non è integrata nella RC1. Nessuna credenziale demo viene riutilizzata.
Non esiste un endpoint pubblico per creare sessioni.

- `db/migrations/001_core.sql`: eseguire una sola volta su database dedicato,
  con un ruolo proprietario di migrazione che possa creare ruoli.
  Non applicare sulle basi esistenti di altri progetti.
- `server/api.ts`: gestore Request/Response; lista ordini, righe e fatture,
  profilo sessione, health. Non consente scritture.
- `server/postgres.ts`: pool PostgreSQL e transazione READ ONLY con
  SET LOCAL ROLE agenziapro_runtime e hash sessione circoscritto alla richiesta.
- Usare un ruolo login dedicato, membro soltanto di agenziapro_runtime;
  non un proprietario, superuser o ruolo BYPASSRLS. URL solo lato server.
- La sessione opaca richiede un token casuale da 32 byte (64 caratteri hex);
  il database conserva solo SHA-256, scadenza, utente e revoca. L'emissione
  sarà effettuata esclusivamente da un backend autenticato dopo scelta e
  verifica del provider di identità; nessun token fisso in produzione.

Test locali: `npm run test:backend` con PGlite (motore PostgreSQL in-process),
fixture sintetiche, API in-process. Il test non costituisce un collaudo
di Neon, TLS, pool remoto, provider di identità o deployment.
Esito fase A: 37 controlli backend superati, oltre agli 85 controlli
preesistenti e ai test PDF; lint e build superati. Il comando npm test
include automaticamente anche i controlli backend.
Il prossimo passo è l'integrazione con autenticazione vera e database
di collaudo dedicato, non l'importazione FileMaker.
