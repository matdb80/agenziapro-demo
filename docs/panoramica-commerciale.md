# Panoramica e statistiche clienti

Applicare la migrazione 021 dopo la 020. La lettura del logo richiede che la mandante risulti nell’elenco dell’utente. Il listino F6 richiede sia la lettura clienti sia la lettura articoli per la stessa mandante. Non vengono concessi accessi diretti alle tabelle dei prezzi.

- La Panoramica confronta l’imponibile e il numero degli ordini dal 1° gennaio a oggi, secondo il calendario di Roma, con lo stesso intervallo dell’anno precedente. Il 29 febbraio viene confrontato con il 28 quando necessario. Il filtro data di Statistiche clienti consente di ripetere il confronto a una data diversa.
- Si contano le testate inoltrate, da inoltrare e di archivio con stato da verificare. Le bozze e le loro revisioni restano separate. La data dell’ultimo ordine indica la copertura osservata. L’assenza di vendite successive può dipendere da importazioni parziali.
- Il riquadro dell’anno intero somma gli ordini da gennaio a dicembre dell’anno precedente. Le variazioni sono esposte sul periodo più recente e solo in presenza di una base positiva. Gli anni interi escludono l’anno di riferimento. Le valute restano separate.
- La media per pezzo usa i netti di riga delle unità EA, PZ, PZ., PZZ, PC, PCS, PEZZO e PEZZI. Se mancano interi dettagli ordine la tabella omette quantità e media unitaria. L’importo medio per ordine comprende tutte le unità.
- L’ordine medio usa le testate. Il prezzo medio ponderato divide la somma degli importi di riga per la quantità nella stessa unità di misura. I clienti senza riordini avevano ordini nel periodo di confronto e nessuno nel periodo selezionato. Filtri di ricerca e paginazione si applicano alla tabella clienti.
- In F6 il netto base considera solo lo sconto di riga. Sono consultabili tutti i codici con regole attive, anche per famiglia e per scaglioni. Il calcolo definitivo resta al motore prezzi della bozza.

## Particolarità prezzo e sconto

La selezione del cliente apre l’elenco paginato delle condizioni dedicate valide oggi, incluse le regole di famiglia. Il pulsante “Apri fasce” modifica gli scaglioni del singolo codice. Il listino di prova non cambia la verifica al salvataggio, che usa l’anno corrente a Roma.

Applicare la migrazione 023 dopo la 022. A ogni salvataggio il netto unitario arrotondato al millesimo deve essere positivo e migliorare il netto generale, le condizioni attive in tutta la fascia e lo scaglione precedente. Non è ammesso aumentare il netto già salvato alla soglia proposta. Si possono rimuovere esplicitamente le fasce. Le anomalie preesistenti restano consultabili. A ogni nuovo calcolo la fascia più conveniente raggiunta si applica solo se migliora il prezzo base e quello ordinario alla data e al listino scelti. Restano invariati la priorità dello sconto manuale e gli ordini storici.
