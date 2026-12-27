# Originali del cliente in Order Entry

## Uso in collaudo

F10 apre il controllo della bozza. Al primo salvataggio si può scegliere **Sì, allega file** o **No, salva senza file**. Su un dispositivo compatibile, **Scatta foto** richiede la fotocamera posteriore. La selezione resta nel browser fino alla conferma. Annullando si torna all’ordine e si scartano i file selezionati.

Nelle revisioni successive il controllo offre **Aggiungi originale**. Il salvataggio segue le regole commerciali della bozza, compreso il ricalcolo. Aggiungere solo un allegato tramite questo flusso genera comunque una nuova revisione commerciale. La conferma rende disponibili i file in **Cliente e testata → Originali cliente** e, se si tratta di una modifica collegata allo storico, in **Ordini e fatture → Righe**. Aprire un riordino crea una bozza indipendente.

I file sono interni. Il PDF e l’email di riepilogo non includono gli originali.

## Persistenza e controlli

Applicare la migrazione 031 dopo la 030 prima di aggiornare il servizio. La migrazione aggiunge una tabella con permessi di sola lettura per il ruolo applicativo e una funzione di salvataggio. I record storici esistenti rimangono invariati.

- Ogni file appartiene alla mandante, alla bozza e alla revisione che lo ha acquisito. L’autore e l’istante provengono dalla sessione e dal database.
- La lettura richiede il permesso di consultare gli ordini della mandante. Per aggiungere file occorre poter compilare la bozza. Il contenuto si scarica su richiesta con gli identificativi della bozza e del file.
- Prezzi, revisione e originali sono controllati nella stessa transazione. Una trasmissione ripetuta deve corrispondere alla registrazione già effettuata. Un duplicato per contenuto nella stessa bozza interrompe il salvataggio.
- Per revisione si accettano fino a otto file per un totale di 10 MiB. I formati previsti sono PDF, JPEG, PNG, WebP, XLS, XLSX, DOCX, MSG ed EML. La verifica del formato e della firma binaria ha portata limitata. Prima dell’uso operativo valutare una scansione antimalware privata, la capacità dell’archivio, i tempi di conservazione e la prova di ripristino di documenti e riferimenti.
- La tabella usa PostgreSQL in collaudo. Per l’archiviazione su larga scala, dimensionare lo spazio sui file effettivi e valutare un archivio di oggetti privato.

## Ordini ricevuti con Outlook

Salvare il singolo messaggio in formato MSG o EML e sceglierlo dal controllo finale. Il sistema conserva i byte originali, compresi gli allegati incorporati e le risposte citate. Prima della conferma verificare che la conversazione possa essere condivisa con chi consulta l’ordine. I file disponibili solo tramite un collegamento esterno rimangono collegamenti.

La verifica controlla la struttura di base del contenitore e gli identificatori di flusso MAPI per MSG, oppure le intestazioni From e Date per EML. Non certifica l’autenticità del mittente. Nessun caricamento di intere caselle, nessuna anteprima HTML, estrazione o apertura automatica.

## Verifica ripetibile

Eseguire `npm test`, `npm run lint` e `npm run build`. I casi per file, autorizzazioni, revisioni, ritrasmissioni e recupero dei byte sono in `test-bozze.ts`. Per una verifica manuale usare documenti di prova.

1. Annullare la selezione di un file e verificare che la bozza resti aperta. Provare il salvataggio esplicito senza file.
2. In un nuovo ordine selezionare due documenti, rimuoverne uno e aggiungerlo di nuovo. Confermare, riaprire e confrontare il file scaricato con quello di partenza.
3. Salvare una nuova revisione con e senza un nuovo file. Controllare numeri, date e operatore e verificare che l’originale iniziale sia ancora disponibile.
4. Provare un duplicato, un file con estensione incongruente e una revisione superata. Verificare che non siano rimasti file o revisioni parziali.
5. Verificare il riepilogo simulato, i permessi di un secondo utente e la separazione da un riordino. Sul telefono reale provare la fotocamera e un PDF multipagina.
