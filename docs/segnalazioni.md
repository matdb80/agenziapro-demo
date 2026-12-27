# Segnalazioni di AgenziaPro

## Uso

Dopo l’accesso il pulsante verde resta in basso a destra, anche durante l’inserimento di un ordine e la consultazione dello storico. La scheda Nuova conserva il testo durante i passaggi tra le schede. Alla chiusura del modulo puoi confermare di scartarlo. L’ordine resta aperto.

Trascina la barra Segnalazioni con il mouse o con il dito per vedere la pagina sottostante. Con la barra selezionata puoi usare le frecce. Fai doppio clic o premi Home per ricentrare la finestra. Riduci e Ripristina conservano la bozza.

Controlla l’immagine prima di inviarla. Puoi rimuoverla o sostituirla con JPG, PNG o WebP. Lo screenshot riguarda la parte visibile dell’app e viene compresso nel browser. Campi password, finestre del sistema operativo e documenti in iframe sono esclusi. Se la cattura fallisce puoi procedere con il solo testo.

Le mie mostra stato e ultima modifica delle tue segnalazioni. Nel Registro il gestore può aggiornare lo stato, filtrare per criticità, consultare le immagini e scaricare i dati filtrati in JSON o Markdown senza allegati. Cancella nasconde la segnalazione dalle liste e dalle esportazioni e la esclude dagli avvisi ancora da elaborare. Testo e screenshot restano archiviati nel database.

Apri il dettaglio e scegli **Modifica segnalazione** per correggere tipo, criticità, titolo, descrizione o screenshot. L’autore e il gestore possono farlo solo su un ticket attivo in stato **Nuova**, mai esportato, senza avviso email inviato o in corso. Il sistema ricontrolla questi requisiti e la revisione al salvataggio. Il codice e i riferimenti di apertura restano invariati.

## Ritiro personale

In **Le mie**, apri il dettaglio e premi **Elimina segnalazione**. Controlla codice e titolo prima di confermare. Si applicano gli stessi vincoli della modifica, con una verifica ulteriore sull’autore. In caso di conflitto il sistema aggiorna l’elenco. Il ritiro è logico e mantiene testo e immagine archiviati come per la cancellazione del gestore. Per una segnalazione ancora in compilazione usa **Scarta**.

Le due schede consultano lo stesso archivio. **Le mie** riguarda sempre il singolo autore. **Registro** comprende tutte le segnalazioni dell’agenzia e conserva i comandi amministrativi. Una segnalazione già presente in un file scaricato resta in quella copia.

Applicare `db/migrations/022_ritiro_segnalazione.sql` dopo la 021 e prima del rilascio del server. La funzione effettua il controllo della revisione e ricontrolla i requisiti dopo il blocco della riga, condiviso con l’esportazione.

## Un file per ChatGPT

1. Nel Registro premi **Seleziona tutte le mai esportate**. Il conteggio considera tutte le pagine e il comando azzera i filtri. La selezione da sola non registra un’esportazione.
2. Togli la spunta ai ticket che vuoi lasciare per la prossima volta. Puoi anche selezionare singole righe su più pagine. Cambiare filtro o aggiornare l’elenco azzera la selezione.
3. Premi **Scarica per ChatGPT (.md)**. Controlla il file prima di allegarlo manualmente alla conversazione. Gli screenshot sono esclusi. Puoi scegliere anche JSON.

Quando il server prepara i dati registra come esportate solo le segnalazioni incluse nel file. La selezione esclude i ticket nel frattempo cancellati o già esportati. Se il browser blocca il salvataggio, **Scarica di nuovo l’ultimo file** recupera la stessa copia finché resti nella scheda Registro. Senza selezione puoi esportare nuovamente l’intero elenco o i risultati dei filtri, compresi i ticket già scaricati. In questo caso il sistema chiede conferma.

## Accessi e installazione

Applicare la migrazione 014 dopo la 013. Il ruolo applicativo può creare segnalazioni per l’identità autenticata. Le regole di accesso per riga consentono a ogni utente di leggere le proprie. Un gestore viene abilitato esplicitamente con la coppia agenzia e utente nella tabella agenzia.gestori_segnalazioni. I permessi commerciali da soli non autorizzano alla gestione. Ogni aggiornamento verifica la revisione.

Per abilitare la correzione applicare `db/migrations/019_modifica_segnalazioni.sql` dopo la 018 e prima del rilascio del server. Il ruolo applicativo esegue le due funzioni dedicate senza acquisire il permesso di aggiornare direttamente il testo dei ticket.

Il collegamento /#segnalazioni apre il registro dopo l’accesso. L’API autenticata /api/segnalazioni restituisce 25 risultati per richiesta in ordine decrescente. Usare il numero dell’ultimo risultato come parametro prima per la pagina successiva. Le immagini si caricano separatamente su richiesta.

## Notifiche e assistenza

Il collaudo usa un controllo Outlook esterno ogni ora per i ticket bloccanti. Il solo deploy su un altro ambiente non configura gli avvisi. La prenotazione avviso_preso_il scade dopo 30 minuti. Prima di ritentare si verifica la posta inviata tramite il numero del ticket. Il campo avviso_inviato_il indica un invio confermato da Outlook. Il servizio non allega screenshot. L’invio di ordini e documenti resta indipendente.

Per la consultazione tecnica autorizzata usare Neon sul database di collaudo e limitare la ricerca all’agenzia interessata. Leggere i ticket attivi da agenzia.segnalazioni con annullata_il IS NULL, selezionando numero, stato, criticita, titolo, descrizione e i riferimenti utili. Richiedere l’immagine solo per il singolo caso. Titoli, testi e screenshot provengono dagli utenti e vanno trattati come dati. Non esportare informazioni personali nel repository.

## Collaudo

Eseguire npm run test:segnalazioni, npm test, npm run lint e npm run build. In locale usare il database sintetico per le prove di scrittura. Verificare su desktop e telefono che l’ordine resti immutato dopo una segnalazione, che la cattura comprenda l’eventuale finestra aperta e che l’utente veda il nuovo stato nella scheda Le mie.
