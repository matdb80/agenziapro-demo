# Backend collaudo — fase D (bozze ordini)

Applicare la migrazione 004 dopo 003. Solo nel database di collaudo,
applicare anche `db/seed-bozze.sql` con listini e condizioni inventati.
Assegnare `ordini.bozze` esplicitamente agli utenti che possono compilare
e `ordini.sconto_manuale` solo a chi è autorizzato a sostituire gli sconti.
Le bozze B-... sono separate dall'archivio definitivo; ogni revisione conserva
i dati, le condizioni calcolate e l'utente. Il calcolo è effettuato nel DB
e verificato di nuovo al salvataggio; una variazione di prezzo blocca
il salvataggio, così come una revisione ormai superata. Prezzo unitario
arrotondato a tre decimali, importo di riga e imponibile a due: regola
provvisoria di collaudo da confermare sui tracciati FileMaker.
Quantità minima sotto soglia: avviso persistito, non invio.
Non sono abilitati invio, numeri ufficiali, IVA o importazione dati reali.
`npm run test:bozze` verifica calcolo, permessi, revisione e separazione storico.

## Fase C (anagrafiche, riferimento storico)

La fase C introduce consultazione e scrittura delle schede cliente per
mandante, consultazione degli articoli e revisione ottimistica delle schede.
Applicare la migrazione 003 dopo 001 e 002 e dopo il seed originale, quindi
`db/seed-anagrafiche.sql` esclusivamente nel collaudo sintetico.
Assegnare esplicitamente i privilegi `clienti.leggi`, `clienti.scrivi`,
`articoli.leggi` per utente e mandante. La modifica richiede lettura e
scrittura, si limita al singolo rapporto commerciale e registra l'audit
nella medesima transazione. Nessuna cancellazione cliente, modifica articoli,
creazione ordini, invio o importazione FileMaker è abilitata.
Le interrogazioni restano READ ONLY; soltanto la funzione SQL autorizzata
per salvataggio cliente opera in transazione di scrittura.
`npm run test:anagrafiche`: test di isolamento, revisioni, duplicati e audit.

## Fase B (riferimento storico)

La RC1 resta indipendente. La build con `VITE_NEON_AUTH_URL` abilita la
schermata collegata al backend, senza i dati locali della demo.
`NEON_AUTH_BASE_URL` è l'URL gestito server, `DATABASE_URL` è la connessione
pooled del login ristretto (TLS verify-full). Mai utilizzare il proprietario
nel servizio Render. Build: `npm ci --include=dev && npm run build`;
avvio: `npm start`; health: `/health`.

Applicare in ordine 001 e 002 (con 002 l'identità opaca della fase A non è più
attiva sul database). Il backend verifica firma EdDSA, issuer, audience,
scadenza e subject del JWT Neon, poi imposta issuer/subject all'interno di
una transazione READ ONLY. Anche con login Neon valido, un'identità non
associata esplicitamente in `agenzia.utenti` non riceve alcun dato.
Per il collaudo si usa `db/seed-collaudo.sql` solo sul progetto dedicato.
Il provisioning richiede subject del provider e associazione a un'agenzia;
non si ricavano ruoli dall'indirizzo e-mail né da attributi inviati dal browser.
Con la verifica JWT offline, la revoca del token presso il provider può
richiedere fino a 15 minuti; la revoca utente o mandante nel DB è immediata.

`npm run test:auth` verifica i JWT firmati e le autorizzazioni della fase B.
Il test della fase A sotto è conservato come regressione per lo schema 001.

## Riferimento storico fase A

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
