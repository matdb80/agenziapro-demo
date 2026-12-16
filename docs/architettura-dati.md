# AgenziaPro — proposta di architettura dati (pre-migrazione)

Stato: proposta da validare. Non è una migrazione eseguibile; non contiene
campi FileMaker confermati, dati reali, credenziali o configurazioni di produzione.

## 1. Separazione degli ambienti

La demo RC1 è un frontend statico con dati fittizi e persistenza locale.
L'applicazione operativa avrà un backend HTTP e PostgreSQL, separati
dalla demo. Accesso al database esclusivamente dal backend.
Repository e ambienti operativi privati prima di caricare dati reali.
Account di collaudo separati da quelli operativi, nessun accesso anonimo
ai dati. Inizialmente nessun invio esterno reale.

## 2. Modello relazionale proposto

Identificativi interni stabili (UUID); chiavi esterne originali conservate
separatamente come testo, senza perdere zeri, prefissi, suffissi o punteggiatura.
Le colonne e le chiavi definitive dipendono dai tracciati confermati.

| Entità | Identità e relazioni | Vincoli e dati fondamentali |
|---|---|---|
| Agenzia | ID interno | Dati societari; nessuna duplicazione fra mandanti |
| Mandante | Agenzia + codice sorgente | Anagrafica, canale di trasmissione, condizioni di default |
| Agente | Agenzia + codice sorgente | Identità commerciale, mandato, validità temporale |
| Utente | Identità provider univoca | Ruoli e privilegi server; stato; eventuale collegamento agente |
| Abilitazione | Utente, agenzia, mandante, privilegio | Separazione degli ambiti; default deny |
| Cliente | ID interno | Anagrafica, referenti, destinazioni, stato |
| Cliente-mandante | Cliente + mandante | Codice cliente della mandante, pagamento, condizioni; unicità da verificare |
| Articolo | Mandante + codice sorgente completo | Codici grezzo/editato e variante distinti; famiglia, UM |
| Listino | Mandante + codice/revisione | Periodo di validità; valuta; eventuale anno |
| Voce listino | Listino + articolo | Prezzo con precisione sufficiente, storico e fonte |
| Condizione cliente | Cliente-mandante + ambito articolo/famiglia | Sconti sequenziali, prezzo netto, quantità minima, validità e priorità |
| Promozione | Mandante + regola | Periodo, ambito, modalità, soglia e valore |
| Ordine testata | ID interno; chiave sorgente esplicita | Numero visibile completo; agente, cliente-mandante, data, riferimenti, note, destinazione, stato |
| Ordine riga | Ordine + posizione/ID sorgente | Articolo, quantità, UM, snapshot di listino, sconti ordinati, prezzi, importi |
| Documento fatturazione | Mandante + identificativo sorgente | Cliente-mandante, numero/data documento, imponibile, natura documento; non derivare dagli ordini |
| Premio annuale | Cliente-mandante + periodo + revisione | Base, soglie, percentuali, regola di applicazione, stato conferma |
| Livello premio | Premio + ordine livello | Fino a 3 livelli per la demo; soglie e percentuali crescenti |
| Evento trasmissione | Ordine/versione + identificativo invio | Stato, hash del contenuto, conferme/scarti, idempotenza, approvazione |
| Evento audit | ID evento | Chi, quando, azione, oggetto, versione, motivo; accesso limitato |
| Lotto importazione | ID lotto, sorgente, hash file | Tracciato/versione, intervallo, stato, contatori e quadrature |
| Riga staging/scarto | Lotto + file + posizione record | Originale riservato, chiave candidata, esito validazione, motivazione |

Non assumere che due clienti con lo stesso nome siano la stessa persona
giuridica. Collegare i record soltanto tramite chiavi confermate o una
riconciliazione esplicita. Non dedurre il mandante da un suffisso non validato.
Conservare i riferimenti e le condizioni applicate all'ordine storico.
Gli aggiornamenti commerciali non ricalcolano retroattivamente gli ordini.

## 3. Calcolo e storico

- Prezzi, aliquote e quantità con tipi decimal/NUMERIC, mai float binari;
  precisione e regole di arrotondamento da verificare sugli esempi.
- Memorizzare ogni sconto nella sequenza applicata; un prezzo netto
  concordato o una promozione ha una fonte separata e tracciabile.
- Il fatturato annuale deriva dai documenti contabili confermati,
  inclusa l'eventuale rettifica di note di credito secondo regole validate.
  La stima da ordini inoltrati è un indicatore distinto e nominato come tale.
- Indici di consultazione per mandante/cliente/data, articolo/data
  e famiglia/data; storico delle condizioni alla data dell'ordine.
- Numerazione nuovi ordini concorrenti: transazione e vincolo di unicità
  dopo conferma del perimetro del progressivo.

## 4. Importazione storica: preflight e staging

1. Manifesto dei file ricevuti: dimensione, SHA-256, codifica, separatore,
   intestazioni, granularità e versione del tracciato.
2. Lettura progressiva/streaming (anche ZIP, senza caricare tutto in RAM):
   parser CSV robusto per campi multilinea e separatori quotati; nessun Excel
   come passaggio obbligatorio per i file grandi.
3. Profilazione per anno, mandante, chiavi, righe e ordini distinti.
   I conteggi dei record CSV non sono conteggi d'ordine.
4. Proposta storico operativo: cinque anni solari (anno corrente e quattro
   precedenti), da confermare rispetto ai cinque anni mobili. Originali
   completi conservati in archivio riservato. Nessuna cancellazione.
   Anagrafiche necessarie ai riferimenti preservate anche se più vecchie.
5. Mappatura esplicita delle colonne per tipo di file. Se una colonna
   non è confermata, conservare il valore originale in staging, senza
   attribuirle un significato. Nessuna promozione automatica a dati veri.
6. Normalizzazione, riconciliazione, controllo integrità referenziale,
   duplicati, valuta, date, sconti, quadrature a livello riga e ordine.
7. Rapporti separati: importabili, scarti, ambigui e record fuori periodo.
   Un totale privo di riscontro resta da verificare.
8. Approvazione del dry-run; import transazionale per lotti reversibili,
   verifica conteggi e totali per mandante/anno, ripetizione idempotente.

L'export operativo verso una mandante è un processo distinto: profilo
versionato del tracciato, file di esempio accettati, confronto con PDF,
approvazione e conferma/scarto. Non è il formato di migrazione per definizione.

## 5. Sicurezza e criteri di accettazione

- Autenticazione reale (provider da scegliere), sessioni revocabili e
  autorizzazione server su ogni lettura/scrittura per ruolo e ambito.
- Nessuna credenziale, CSV, documento commerciale o dato reale in Git,
  bundle frontend, output pubblici o log. Segreti solo lato server.
- Backup cifrati, verifica di ripristino in ambiente isolato, gestione
  controllata delle cancellazioni e retention. Piano e costi da confermare.
- Due operatori concorrenti: niente collisioni di numerazione o aggiornamenti
  persi; ordine inoltrato protetto e revisioni tracciate.
- Test: isolamento mandanti, privilegi lettore, accesso revocato, import
  ripetuto, record orfani, conflitti, separatori e date, decimali, varianti,
  scarti riproducibili, quadrature e ripristino backup.

## 6. Sequenza di realizzazione

Fase A: schema e API di collaudo con dataset sintetico, senza import reale.
Fase B: autenticazione, separazione autorizzazioni e persistenza server.
Fase C: importatore parametrico, dry-run e storico articolo/famiglia.
Fase D: conferma del tracciato, riconciliazione dei dati reali in staging.
Fase E: export operativo, verifiche utente, autorizzazione alla messa in esercizio.

Gate bloccanti prima di import reale: tracciati e chiavi confermati,
ambiente privato e autentico, backup/ripristino testati, quadrature approvate.
