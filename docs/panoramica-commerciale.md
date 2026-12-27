# Panoramica e statistiche clienti

Applicare la migrazione 021 dopo la 020. La lettura del logo richiede che la mandante risulti nell’elenco dell’utente. Il listino F6 richiede sia la lettura clienti sia la lettura articoli per la stessa mandante. Non vengono concessi accessi diretti alle tabelle dei prezzi.

- La Panoramica confronta l’imponibile e il numero degli ordini dal 1° gennaio a oggi, secondo il calendario di Roma, con lo stesso intervallo dell’anno precedente. Il 29 febbraio viene confrontato con il 28 quando necessario. Il filtro data di Statistiche clienti consente di ripetere il confronto a una data diversa.
- Si contano le testate inoltrate, da inoltrare e di archivio con stato da verificare. Le bozze e le loro revisioni restano separate. La data dell’ultimo ordine indica la copertura osservata. L’assenza di vendite successive può dipendere da importazioni parziali.
- Il fatturato annuale precedente e il fatturato del periodo selezionato usano gli imponibili delle fatture verificate meno il valore assoluto delle note di credito verificate. Altri documenti e importi senza verifica sono esclusi. Il rapporto con il fatturato annuale esprime la quota raggiunta dall’ordinato. I risultati sono separati per valuta.
- L’ordine medio usa le testate. Il prezzo medio ponderato divide la somma degli importi di riga per la quantità nella stessa unità di misura. I clienti senza riordini avevano ordini nel periodo di confronto e nessuno nel periodo selezionato. Filtri di ricerca e paginazione si applicano alla tabella clienti.
- In F6 il netto base considera solo lo sconto di riga. Sono consultabili tutti i codici con regole attive, anche per famiglia e per scaglioni. Il calcolo definitivo resta al motore prezzi della bozza.
