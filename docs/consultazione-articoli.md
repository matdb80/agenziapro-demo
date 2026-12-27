# Consultazione articoli e ordini

## Catalogo articoli

Cerca il codice, la descrizione o la famiglia e apri una riga con un clic o con Invio. La scheda commerciale richiede i permessi di lettura su articoli, clienti e ordini della stessa mandante. Chi vede solo il catalogo può consultare i listini e le condizioni generali.

**Vendite e ordini** parte dagli ultimi 24 mesi, calcolati alla data italiana di consultazione. Scegli le due date e premi **Applica periodo** per cambiare intervallo. Gli estremi sono inclusi. Il listino di riferimento e le promozioni in corso si riferiscono a oggi, anche consultando un periodo passato.

- **Vendite** comprende gli ordini inoltrati e quelli importati con stato da verificare. Un avviso indica quanti ordini provengono da quest’ultimo gruppo.
- **Ordini non inoltrati** comprende gli ordini in archivio ancora in bozza o da inoltrare.
- **Bozze salvate** mostra l’ultima revisione di ciascuna bozza di AgenziaPro. Una revisione dello stesso ordine rimane separata dall’originale.

Il riepilogo conta una volta ciascun ordine e cliente. Quantità e importi delle righe sono sommati su tutte le pagine e separati per unità di misura e valuta. Gli importi sono quelli delle righe ordine, prima degli eventuali sconti di testata. Le fatture restano escluse.

Per consultare le condizioni attuali passa a **Condizioni clienti**. Puoi digitare un codice o parte della ragione sociale in **Cerca cliente** e scegliere il risultato. **Tutti i clienti** rimuove il filtro. La stessa ricerca è disponibile nella scheda aperta dall’ordine e non cambia l’intestatario.

## Ordini e fatture

Scegli il criterio e il verso di ordinamento per tutto l’elenco, anche su più pagine. In modifica ordine, **Ordinamento righe** o **Shift+F2** permette di scegliere il verso e il criterio. Le modifiche all’ordine delle righe si salvano nella bozza.

Apri **Righe** oppure **Ordini collegati** su una fattura con riferimenti consultabili. L’icona dell’orologio accanto al codice apre lo storico del cliente per quell’articolo. Le righe di una fattura provengono dagli ordini collegati. Se manca la sequenza sconti e il netto è inferiore al listino, la percentuale contrassegnata come calcolata esprime la riduzione complessiva sul prezzo di listino.

## Logo della mandante

Da **Ditte mandanti → Scheda** scegli **Carica logo**, controlla l’anteprima e premi **Salva mandante**. Sono accettati PNG, JPG e WebP fino a 8 MB. Il browser ridimensiona il logo conservando le proporzioni. Puoi sostituirlo o rimuoverlo prima di salvare. La modifica riguarda l’anagrafica della mandante.

Applicare la migrazione `020_logo_mandante.sql` dopo la 019 e prima di aggiornare il servizio. Il controllo della revisione e le autorizzazioni per il logo sono quelli della scheda.
