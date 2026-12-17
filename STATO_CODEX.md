# AgenziaPro — ripresa Codex, RC1 (16 dicembre 2026)

> Aggiornamento 17 dicembre: il client connesso al collaudo ha ora una
> panoramica e un order entry rinnovati, con PDF della revisione registrata,
> comandi rapidi e storico contestuale. Vedi
> [percorso dimostrativo](docs/demo-2026-12-18.md) e
> [standard tastiera](docs/order-entry-tastiera.md).
> Le informazioni sulla demo locale sottostanti descrivono il prototipo
> precedente, non il servizio connesso a Neon.

## Avvio e verifiche

Demo locale del gestionale per agenzie commerciali. Non è un sistema di
produzione. Node.js 24 LTS consigliato (verificato con 24.24.0).

```sh
npm ci
npm run dev
npm test
npm run lint
npm run build
```

I test PDF possono anche generare campioni di verifica:

```sh
node --import tsx test-pdf.ts .tmp/pdf
```

La demo usa dati fittizi e conserva le modifiche nel localStorage del browser.
Non inserire dati personali o commerciali reali: credenziali, privilegi e
persistenza sono soltanto dimostrativi.

## Perimetro

Baseline locale: commit cb083b3 della versione completa del pacchetto
Passaggio_progetto_AgenziaPro_a_Codex_2026-12-16. La versione precedente
è stata consultata soltanto per ricostruire la compatibilità dei dati.
Le specifiche, la matrice funzionale e gli allegati del pacchetto originale
rimangono documentazione di riferimento.

## Decisioni provvisorie implementate

- Premio annuale stimato: somma dell'imponibile degli ordini Inoltrati,
  nell'anno solare della data ordine e per il medesimo cliente e mandante.
  Esclusi IVA, bozze e ordini fuori periodo. Non rappresenta il fatturato
  effettivo. La percentuale della soglia più alta raggiunta si applica
  all'intera base (non a scaglioni). Soglie validate e anno selezionabile.
  Restano da confermare base contrattuale, storicizzazione delle soglie,
  resi, note di credito e fatture.
- PDF ordine: descrizioni e riferimenti su più righe, intestazioni ripetute,
  totali non spezzati, numeri allineati e logo in proporzione.
- Sconto manuale conservato al cambio quantità; controllo dei valori
  e delle autorizzazioni nell'editor e nelle azioni di inoltro/eliminazione.
- Privilegi di demo derivati dall'utente corrente; sessioni obsolete
  non conservano i privilegi precedenti.
- Persistenza: recupero compatibile della chiave locale v1, normalizzazione
  di dati e premi precedenti, blocco di scrittura automatica in caso
  di archivio illeggibile. Nessuna cancellazione dello storico originale.
- Correzioni ESLint e comando test riproducibile.

## Verifiche

Comandi: npm test, npm run lint, npm run build.
85 controlli di scenario superati; verifiche automatiche anche
su prezzi, promozioni, ordini, premi, privilegi,
migrazione locale e PDF. PDF campione su una pagina e su più pagine,
con logo di prova e 34 righe di ordine.

Non costituiscono un collaudo funzionale completo del browser, né
un collaudo di autenticazione o autorizzazione server.

## Prossimi passi

1. Confermare le regole del premio con chi gestisce FileMaker.
2. Ottenere dal referente del gestionale le risposte sul tracciato ordini e sulle relazioni
   anagrafiche, distinzioni fra ordini, righe e documenti e campi data.
   Il questionario di chiarimento separato resta il riferimento.
3. Progettare importazione in area di staging, validando chiavi, duplicati,
   scarti e quadrature. Per il dettaglio storico proporre gli ultimi cinque
   anni senza eliminare gli originali.
4. Progettare backend, database, autorizzazioni effettive lato server,
   audit e backup; non usare il localStorage come archivio aziendale.
5. Collaudo end-to-end con utenti e dispositivi reali prima di qualsiasi
   rilascio o importazione definitiva.

Nessuna importazione di dati reali. La pubblicazione della demo non
costituisce un rilascio operativo.
