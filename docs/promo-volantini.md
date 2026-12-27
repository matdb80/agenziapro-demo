# Promo e volantini in collaudo

Selezionare la mandante e aprire **Promo e volantini → Nuova campagna**. La consultazione richiede la lettura di clienti e articoli. Per la modifica servono anche una mandante attiva, la scrittura clienti e il permesso di sconto manuale. Le analisi e la selezione per acquisti richiedono la lettura degli ordini.

## Preparare la campagna

1. Compilare il nome, le date comprese e l’anno di listino da confrontare con il catalogo. Lasciare lo stato **Bozza** fino alla verifica.
2. Scegliere i codici dal catalogo, usare **Scarica modello con tutti i codici** oppure importare l’Excel della mandante. Le importazioni aggiungono righe alla bozza, fino a 500 condizioni complessive.
3. Per il tipo **netto** inserire il prezzo unitario. Per **extra** inserire i punti percentuali che si aggiungono allo sconto di riga. Scrivere 5 per cinque punti. Listino e soglia sono facoltativi. Una soglia vuota vale per tutte le quantità.
4. Per aggiungere altri scaglioni usare lo stesso codice e lo stesso tipo. A quantità maggiori devono corrispondere prezzi migliori. La quantità è quella della singola riga.
5. Con **Controlla righe** verificare codici, listini, soglie, conflitti, validità e possibili svantaggi rispetto agli sconti di riga. Una modifica richiede un nuovo controllo. Il salvataggio ripete la verifica sul server e controlla la revisione.
6. Per rendere la campagna operativa scegliere **Attiva**, ricontrollare e premere **Salva e attiva**. La sospensione rimuove solo le condizioni di questa campagna dai nuovi calcoli. I documenti e le revisioni salvate restano invariati.

## Trascrivere una promo da un PDF

Scegliere l’anno di listino nella campagna e scaricare il modello. Se si scarica il modello dalla pagina senza campagne, viene proposto l’anno corrente. Le colonne A e B contengono tutti i codici della mandante come testo e le descrizioni. Usare i filtri per trovare gli articoli. Per una promo su 20 articoli basta compilare le 20 righe interessate, anche distanti tra loro. Non occorre cancellare le altre.

| Colonna | Cosa inserire |
| --- | --- |
| C · Listino dell’anno scelto € | Prezzo di anagrafica già compilato. La cella resta vuota quando manca il prezzo per quell’anno. |
| D · Tipo promo | Facoltativo. Se lasciato vuoto, viene dedotto dalla colonna F o G. |
| E · Da quantità | Minimo incluso. Per esempio, 20 per una promo da 20 pezzi. Vuoto per qualsiasi quantità. |
| F · Netto unitario € | Prezzo promozionale per unità, per esempio 7,30. Lasciare G vuota. |
| G · Extra (punti %) | Punti da aggiungere allo sconto di riga. Scrivere 5 per passare dal 30% al 35%. Lasciare F vuota. |

Il listino è un riferimento. **Controlla righe** confronta i prezzi delle sole righe in promo con il catalogo aggiornato e segnala eventuali differenze. L’importazione lascia invariata l’anagrafica.

Con **Importa Excel** scegliere il modello compilato. Una soglia o un tipo da soli richiedono una correzione. Il messaggio indica la riga del foglio. Per un secondo scaglione copiare la riga in fondo al foglio e cambiare soglia e condizione. Il modello di un’altra mandante viene rifiutato.

## Usare un Excel ricevuto dalla mandante

Scegliere **Importa Excel** e controllare le colonne proposte. Correggere gli abbinamenti dai menu e verificare l’anteprima prima di aggiungere le righe. Uno sconto totale è diverso dai punti di sconto extra. Se il file riporta uno sconto totale, chiarire la condizione prima di procedere.

Usare un file .xlsx fino a 10 MB con un solo foglio, intestazioni e valori senza formule, macro o collegamenti esterni. Se le intestazioni sono insolite, metterle nella prima riga. Il precedente modello resta leggibile. La sua colonna **Valore** contiene il prezzo unitario per **netto** e i punti di sconto aggiuntivi per **extra**.

## Provare l’ordine

Il calcolo usa data ordine e listino selezionato. Gli sconti manuali, le particolarità per quantità e i netti concordati hanno priorità. La promozione gestita si applica solo se migliora il prezzo alternativo e resta positiva. Alla prossima soglia il motore ripete il calcolo. La variazione mostrata riguarda la riga prima dello sconto di testata. Solo un clic su **Porta a** modifica la quantità.

Esempio sintetico con listino 15,660 €, sconto di riga 50% e netto 7,300 € da 20 pezzi. A 19 pezzi il totale riga è 148,77 €. A 20 è 146,00 €. Il risparmio è 2,77 €.

## Documenti, clienti e risultati

- **Leggi PDF** lavora nel browser. Per una scansione usa il riconoscimento ottico neurale italiano. Sono ammessi fino a 12 pagine e 10 MB. Il riconoscimento delle condizioni cerca un codice a inizio riga e un solo prezzo in euro o extra percentuale. Verificare sempre codici, soglie e prezzi e correggere il testo prima di aggiungere le proposte. Una pagina grafica può richiedere trascrizione manuale.
- Collegare il documento della cartella della mandante o generare un PDF con le righe selezionate. Per il PDF nominativo scegliere un solo cliente. Il PDF riepiloga le condizioni della campagna. Solo l’ordine confronta tutte le condizioni personali.
- **Clienti e invii** ordina per acquisti diretti e famiglie affini nei 24 mesi precedenti. Si può registrare un contatto o preparare fino a 20 messaggi individuali con allegato comune. Verificare destinatari, allegati e modalità indicata nell’anteprima. La simulazione è registrata separatamente.
- **Risultati** confronta vendite in euro degli articoli nel periodo con il periodo precedente di pari durata. Il confronto include vendite a prezzi diversi e non misura da solo l’effetto della promozione. La provvigione è stimata con la percentuale facoltativa della campagna sugli importi di riga. Le bozze con promo applicata sono separate e contate solo alla revisione corrente.

## Verifiche tecniche

Applicare le migrazioni fino alla 018 inclusa prima della versione aggiornata del server. Per le prove locali usare `npm run test:campagne`, `npm test`, `npm run lint` e `npm run build`. I test usano PGlite e dati sintetici. Gli asset OCR vengono inclusi durante la build e serviti dalla stessa origine.
