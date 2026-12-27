# Aspetto del profilo

La schermata di accesso mantiene il marchio Agenda originale. Nel gestionale connesso ogni utente può scegliere Agenda o una stagione nel proprio profilo, con la stessa preferenza per tutte le mandanti. I colori sono ricavati dal file agenda-originale.webp. Il rosa acceso resta un accento e il tono scuro consente l’uso di testo bianco sulle azioni principali.

La scelta iniziale è Agenda. Con «Segui le stagioni» il tema cambia all’inizio di marzo, giugno, settembre e dicembre secondo l’ora italiana. Il controllo si aggiorna ogni minuto o quando si torna alla pagina. La selezione di un singolo tema disattiva il cambio automatico.

Il movimento decorativo è limitato alla testata di Panoramica e all’anteprima del profilo. La pausa in testata è temporanea. La disattivazione nel profilo è persistente. Se il dispositivo richiede meno movimento l’animazione rimane disattivata anche con preferenza attiva. Le animazioni sono escluse dalla stampa.

## Verifiche per il collaudo

Usare la migrazione 032 dopo la 031 per il pacchetto completo. Le migrazioni sono destinate alla base precedente a entrambe. Il profilo usa GET e PUT su `/api/aspetto`. La versione impedisce di sovrascrivere una scelta più recente da un’altra sessione.

- Testare due utenti della stessa agenzia e il salvataggio concorrente. Eseguire i test di `test-bozze.ts`.
- Verificare su desktop e telefono i cinque temi, la pausa, l’annullamento e le preferenze di accessibilità.
- Con due mandanti controllare che il tema persista, che le tabelle restino leggibili e che nessun elemento decorativo si muova in Order Entry.
- Prima della pubblicazione confermare il colore istituzionale e, se possibile, sostituire il piccolo file raster con il logo vettoriale ufficiale.
