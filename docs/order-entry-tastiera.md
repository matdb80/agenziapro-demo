# AgenziaPro — Standard tastiera per order entry

Decisione utente, 17/12/2026: adottare le convenzioni di Passepartout Mexal
come riferimento esclusivamente per l'ergonomia da tastiera; grafica e UX
visiva di AgenziaPro sono autonome, moderne e orientate alla leggibilità.
Questa specifica sostituisce
le precedenti proposte di assegnazione dei tasti funzione.

## Convenzioni di riferimento

Le funzioni variano secondo il campo attivo e la maschera, non sono tutte
scorciatoie globali. Mostrare sempre i comandi applicabili con etichetta e tasto;
ogni comando disponibile da tastiera è disponibile anche come pulsante.

| Tasto | Contesto AgenziaPro | Comportamento |
|---|---|---|
| Invio / freccia giù | Campo | Valida e avanza; in elenco conferma la scelta; non salva l'intero documento. |
| Tab / Shift+Tab | Campo | Avanti / indietro nell'ordine logico; preserva l'accessibilità nativa. |
| Freccia su | Campo / griglia | Campo o riga precedente; nelle liste sposta la selezione. |
| Esc | Maschera / finestra | Esce dalla finestra attiva; se esistono modifiche della bozza chiede conferma prima di scartarle. |
| F1 | Campo | Guida contestuale. |
| Shift+F2 | Righe dell’ordine | Scegli Crescente o Decrescente e premi 1 per famiglia, 2 per codice o 3 per quantità. Le righe prive del dato restano in fondo. |
| F2 | Codice cliente/articolo, campo codificato | Ricerca o elenco dei valori; precompila il filtro con il testo digitato. |
| F3 | Cliente / prezzo | Ricerca per nominativo; sul prezzo consultazione dei listini (convenzione contestuale). |
| F4 | Cliente / articolo / elenco documenti | Altri criteri cliente; scheda articolo con permessi; nuovo documento in elenco. |
| F5 | Cliente / corpo ordine | Note e avvisi del cliente. |
| Shift+F5 | Cliente | Storico ordini e riepilogo documenti di fatturazione per anno. |
| F6 | Testata | Condizioni attive del cliente alla data dell’ordine, anche con bozza vuota. Consulta particolarità, listino completo e promozioni. |
| F7 | Corpo ordine | Inserisci riga nella posizione corrente. |
| F8 | Corpo ordine | Rimuovi riga della bozza corrente, con salvaguardia da errore; mai cancella documenti storici. |
| F9 | Maschera attiva | Elenco navigabile dei tasti disponibili. |
| F10 | Maschera attiva | Conferma finestra; nell'ordine apre il riepilogo/conferma della bozza verificata lato server, poi salvataggio esplicito; mai inoltro. |
| F11 | Corpo ordine | Cerca riga per codice, descrizione o famiglia. Invio apre la prima corrispondenza dando precedenza al codice esatto. Un clic sceglie l’occorrenza. La riga viene centrata ed evidenziata in verde, con il cursore sulla quantità o sul codice in sola lettura. |
| Shift+F4 | Cliente | Apre scheda cliente / nuova anagrafica secondo permessi. |
| Shift+F6 | Riga vuota | Richiama altro documento da cui copiare righe (funzione futura). |
| Shift+F7 | Articolo | Storico ordini dello stesso articolo o di altri articoli della famiglia, per cliente o mandante. |
| Shift+F11 | Ordine | PDF della revisione salvata senza uscire. |
| Ctrl+Home / Ctrl+End | Codice articolo | Prima riga / prima riga libera. |

Le assegnazioni di contesto seguono Mexal per le funzioni utili al flusso;
non replicare contabilità, magazzino o produzione che AgenziaPro non gestisce.
F3 sul prezzo, per esempio, è documentato nella maschera di righe collegate.

## Flusso da tastiera

1. Digitare codice cliente e Invio; ricerca assistita se non univoco.
2. Precompilare condizioni e saltare campi facoltativi già corretti.
3. Digitare codice articolo, Invio, quantità, Invio; calcolare i prezzi
   automaticamente senza obbligare l'operatore a un comando separato.
4. Se non ci sono anomalie, procedere al successivo codice articolo; le
   condizioni e le quantità minime devono essere immediatamente visibili.
5. F6 per condizioni, F7/F8 per righe, Shift+F7 per storico senza perdere
   contenuto o posizione del cursore nell'ordine.
6. F10 per riepilogo e salvataggio bozza; il futuro inoltro resta un'azione
   separata, con anteprima e specifica approvazione.

## Vincoli e criteri di collaudo

- Griglia compatta desktop; usare controlli equivalenti touch su mobile.
- Focus visibile, ordine logico, ritorno al campo di origine chiudendo
  una finestra collegata, selezione del testo numerico quando utile.
- Non intercettare Invio durante composizione IME o nelle note multilinea;
  non distruggere la navigazione/accessibilità standard.
- Gestire pressione prolungata, richieste asincrone e salvataggio duplicato.
- Mostrare soltanto azioni consentite dai permessi e non ancora disattivate.
- F1/F3/F5/F6/F11 e combinazioni possono essere riservati dal browser
  o sistema operativo; verificare Chrome/Edge desktop anche in modalità
  installata se disponibile. Mantenere equivalenti cliccabili; non promettere
  che tutti i tasti siano intercettabili in ogni ambiente.
- Collaudo: inserire almeno 20 righe senza mouse, ricerca non univoca,
  codice errato, promozione, minima, sconto autorizzato/non autorizzato,
  apertura e chiusura maschere, F7/F8, Esc e F10, conflitto revisione.
  Misurare tempo e numero di interazioni, senza perdere dati.
- Non cambiare la logica di calcolo server, gli snapshot storici, la
  numerazione provvisoria o la segregazione dei mandanti per introdurre la UX.

## Manuale ufficiale consultato

- [Tasti funzione](https://www.edupass.it/manuali/manualistica-mexal/manuale-prodotto?a=manuale-prodotto/nozioni-generali/componente-client/tasti-funzione)
- [Testata documento](https://www.edupass.it/manuali/manualistica-mexal/manuale-prodotto?a=manuale-prodotto/magazzino/emissione-revisione-documenti/testata-del-documento)
- [Corpo documento](https://www.edupass.it/manuali/manualistica-mexal/manuale-prodotto?a=manuale-prodotto/magazzino/emissione-revisione-documenti/corpo-del-documento)
- [Condizioni commerciali](https://www.edupass.it/manuali/manualistica-mexal/manuale-prodotto?a=manuale-prodotto/magazzino/emissione-revisione-documenti/testata-del-documento/condizioni-commerciali-documento)
- [Ricerca clienti](https://www.edupass.it/manuali/manualistica-mexal/manuale-prodotto?a=manuale-prodotto/azienda/docuvision/gestione-documento/parametri-ordinepreventivomatrice)
- [Righe collegate](https://www.edupass.it/manuali/manualistica-mexal/manuale-prodotto?a=manuale-prodotto/magazzino/emissione-revisione-documenti/ordini-clienti-automatici/particolarit-righe-collegate)

## Stato della bozza dimostrativa del 17 dicembre

Implementati nel client connesso: ricerca esatta e assistita (F2/F3 e Invio),
Tab nativo, Invio codice-quantità-codice, scheda cliente e articolo,
condizioni applicate, inserimento F7, rimozione F8 con conferma, storico
cliente-articolo Shift+F7, F9/F1 guida, F10 riepilogo e secondo F10 o pulsante
per salvare la revisione, Esc, ricerca delle righe F11 e PDF dello snapshot
salvato Shift+F11. Pulsanti equivalenti in caso di tasti riservati dal browser.
F3 sulla riga selezionata apre listini annuali e condizioni registrate;
Shift+F5 apre il riepilogo annuale del cliente. Shift+F7 permette di
distinguere articolo/famiglia e cliente/mandante, sempre in sola lettura.
La navigazione con frecce fuori dalle liste, la copia da un altro documento
e gli altri criteri avanzati rimangono
evoluzioni della specifica. Il collaudo desktop a 20 righe via tastiera è
ancora da eseguire sul browser effettivamente utilizzato dall'operatore.
