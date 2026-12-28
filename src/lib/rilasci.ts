export type Rilascio = {
  numero: number
  data: string
  codice: string
  titolo: string
  note: string[]
}

// Il primo elemento usa il codice della build aperta. Per lo storico si usano
// le revisioni effettivamente pubblicate sul collaudo connesso, in ordine inverso.
export const rilasci: Rilascio[] = [
  {
    numero: 38, data: '2026-12-28', codice: '',
    titolo: 'Ordine corrente in prima riga nello storico vendite',
    note: [
      'Dalla riga dell’articolo apri Storico vendite. La prima riga evidenziata mostra l’ordine che stai visualizzando, con la data, la quantità, il listino, la condizione applicata, il netto unitario e l’importo. Sotto trovi le vendite registrate.',
      'Per una bozza, il confronto usa l’ultima vendita al cliente negli ultimi 24 mesi, anche se cambi pagina. Da Ordini e fatture, apri Righe per vedere l’originale in prima posizione, una sola volta. Ogni vendita mantiene il confronto con la precedente. Il trattino indica che il confronto non è disponibile.',
    ],
  },
  {
    numero: 37, data: '2026-12-28', codice: '41a31e9',
    titolo: 'Frecce per gli aumenti e i cali di prezzo',
    note: [
      'Dalla riga dell’ordine apri Storico vendite. Nella colonna Variazione, la freccia verde verso l’alto indica un aumento del prezzo netto e quella rossa verso il basso una diminuzione. Lo 0,00% e il trattino restano senza freccia.',
      'Passa il puntatore sulla percentuale o sull’intestazione per vedere a quale ordine si riferisce il confronto.',
    ],
  },
  {
    numero: 36, data: '2026-12-28', codice: 'a6445b9',
    titolo: 'Variazione del prezzo rispetto alla vendita precedente',
    note: [
      'Dalla riga dell’ordine apri Storico vendite. In alto, «Prezzo netto dell’ordine corrente» indica il prezzo unitario dell’articolo dopo gli sconti.',
      'Negli ultimi 24 mesi, ogni riga mostra la variazione del netto unitario rispetto alla vendita precedente dello stesso articolo al cliente. Il confronto usa i prezzi originali, a parità di valuta e unità di misura. Un trattino indica che il confronto non è disponibile.',
    ],
  },
  {
    numero: 35, data: '2026-12-27', codice: '2346db5',
    titolo: 'Arrotondamenti nei PDF delle statistiche clienti',
    note: [
      'In Statistiche clienti, PDF cliente ora confronta i mesi con i totali del periodo a quattro decimali. Le differenze dovute alla sola stampa in centesimi non bloccano più il download.',
      'PDF elenco somma gli importi dei clienti selezionati prima di arrotondare il totale. Entrambi i PDF mantengono gli importi originali degli ordini.',
    ],
  },
  {
    numero: 34, data: '2026-12-27', codice: '9ac28e2',
    titolo: 'Consegne indicative e promemoria',
    note: [
      'In Order entry puoi inserire una data indicativa di consegna. È facoltativa e lascia intatte le indicazioni di consegna in testo libero.',
      'In I miei promemoria apri Consegne per consultare le date delle bozze salvate, filtrare per cliente, periodo o mandante e riaprire l’ordine. La campanella riprende la data senza inviare nulla in automatico.',
      'La data compare nel PDF interno. Attiva “Mostra la data anche nel PDF cliente” per includerla nel riepilogo. Se cambi la data, devi selezionare di nuovo la casella.',
    ],
  },
  {
    numero: 33, data: '2026-12-27', codice: '3ce40ce',
    titolo: 'PDF Agenda e note di rilascio',
    note: [
      'Da Order entry scarica la bozza interna o il riepilogo cliente. In Ordini e fatture apri Righe per il PDF dell’ordine storico.',
      'In Statistiche clienti scarica la scheda del cliente con il confronto mensile e annuale o il PDF di tutti i clienti filtrati, anche su più pagine.',
      'Apri Info versione dalla barra in alto per vedere le modifiche senza uscire dall’ordine. Puoi cercare una funzione o copiare la versione da indicare in una segnalazione.',
    ],
  },
  {
    numero: 32, data: '2026-12-27', codice: 'f456dcc',
    titolo: 'Originali dell’ordine, Outlook e temi personali',
    note: [
      'In Order entry, premi F10 per allegare un documento, scattare una foto o salvare la bozza senza file. Puoi aggiungere fino a 8 file per revisione, per un totale di 10 MB.',
      'Puoi conservare i messaggi Outlook in formato MSG o EML. Chi può consultare l’ordine può scaricare il messaggio completo da Originali cliente. I file restano esclusi dal PDF e dall’email di riepilogo.',
      'In Aspetto scegli Agenda o uno dei quattro temi stagionali. Puoi seguire le stagioni in automatico e disattivare le animazioni.',
    ],
  },
  {
    numero: 31, data: '2026-12-27', codice: '841a1af',
    titolo: 'Profili e permessi per mandante',
    note: [
      'In Utenti e permessi gli amministratori possono scegliere tra quattro profili, assegnare i permessi per ciascuna mandante e consultare i promemoria dell’agenzia.',
    ],
  },
  {
    numero: 30, data: '2026-12-27', codice: 'f1b9acb',
    titolo: 'I miei promemoria',
    note: [
      'Consulta i promemoria ricevuti e inviati e filtrali per mandante. Solo il destinatario può segnare un promemoria come fatto.',
    ],
  },
  {
    numero: 29, data: '2026-12-27', codice: '46cb2e4',
    titolo: 'Promemoria collegati agli ordini',
    note: [
      'Invia a un collega un promemoria riferito a un articolo, un ordine, una riga o una bozza salvata.',
    ],
  },
  {
    numero: 28, data: '2026-12-27', codice: 'f02e1b8',
    titolo: 'Link preferiti in Panoramica',
    note: [
      'Salva i collegamenti che usi spesso. I tuoi preferiti restano disponibili anche quando cambi mandante.',
    ],
  },
  {
    numero: 27, data: '2026-12-27', codice: '1adccaf',
    titolo: 'Controlli sui prezzi e sugli invii',
    note: [
      'Aggiunti controlli sui prezzi e sulle anagrafiche. Se un invio si interrompe, puoi riprenderlo per i soli destinatari rimanenti.',
      'Dalla Panoramica puoi aprire direttamente bozze e schede cliente.',
    ],
  },
  {
    numero: 26, data: '2026-12-27', codice: '3fd14e1',
    titolo: 'Condizioni e confronto annuale',
    note: [
      'Consulta le particolarità di prezzo per cliente, controlla i prezzi netti e confronta l’ordinato tra anni.',
    ],
  },
  {
    numero: 25, data: '2026-12-27', codice: '935aca8',
    titolo: 'Ricerca nelle righe e statistiche',
    note: [
      'Cerca una riga dell’ordine, consulta le condizioni del cliente e le statistiche per mandante. Puoi ritirare una tua segnalazione prima dell’invio.',
    ],
  },
  {
    numero: 24, data: '2026-12-27', codice: '18e286d',
    titolo: 'Scheda articolo e storico dei documenti',
    note: [
      'Consulta le vendite dalla scheda articolo e accedi allo storico dai documenti. Aggiornati gli ordinamenti, la ricerca clienti e la gestione del logo della mandante.',
    ],
  },
  {
    numero: 23, data: '2026-12-27', codice: 'a2459ec',
    titolo: 'Gestione delle segnalazioni',
    note: [
      'Puoi spostare la finestra delle segnalazioni. I controlli impediscono di sovrascrivere modifiche più recenti. Le segnalazioni mai esportate si possono raccogliere in un solo file.',
    ],
  },
  {
    numero: 22, data: '2026-12-27', codice: '5556073',
    titolo: 'Listino nel modello Excel delle promozioni',
    note: [
      'Nella colonna C del modello trovi il listino di anagrafica per anno e mandante.',
    ],
  },
  {
    numero: 21, data: '2026-12-27', codice: '8cbd6ab',
    titolo: 'Importazione guidata delle promozioni',
    note: [
      'Scarica il modello Excel con il catalogo della mandante o associa le colonne di un foglio esterno durante l’importazione.',
    ],
  },
  {
    numero: 20, data: '2026-12-26', codice: '024633c',
    titolo: 'Promo e volantini',
    note: [
      'Importa le promozioni da Excel e leggi i PDF con riconoscimento del testo sul dispositivo. In Order entry trovi prezzi e soglie delle promozioni. Puoi consultare contatti e risultati delle campagne.',
    ],
  },
  {
    numero: 19, data: '2026-12-26', codice: 'c3b8682',
    titolo: 'Ordinamento delle righe',
    note: [
      'In Order entry premi Maiusc+F2 per ordinare le righe per famiglia, codice articolo o quantità.',
    ],
  },
  {
    numero: 18, data: '2026-12-26', codice: '2943948',
    titolo: 'Condizioni e storico dell’articolo',
    note: [
      'Consulta condizioni e storico dalla scheda articolo. Aggiornate la gestione delle righe e delle famiglie e l’indicazione del numero di esportazioni.',
    ],
  },
  {
    numero: 17, data: '2026-12-23', codice: 'b99cd80',
    titolo: 'Avviso di vendita unica',
    note: [
      'La riga dell’ordine evidenzia quando il cliente ha acquistato l’articolo una sola volta negli ultimi due anni.',
    ],
  },
  {
    numero: 16, data: '2026-12-22', codice: '4bd9886',
    titolo: 'Segnalazioni con schermata',
    note: [
      'Invia una segnalazione senza lasciare la pagina, allega una schermata e segui lo stato in Le mie. Gli amministratori possono consultare il registro.',
    ],
  },
  {
    numero: 15, data: '2026-12-22', codice: '676c49a',
    titolo: 'Storico vendite per cliente',
    note: [
      'Dalla riga dell’ordine puoi consultare le vendite dell’articolo al cliente negli ultimi 24 mesi.',
    ],
  },
  {
    numero: 14, data: '2026-12-22', codice: 'ce7f8b5',
    titolo: 'Archivio e riordino',
    note: [
      'Consulta lo storico di prova proveniente da FileMaker e crea un riordino da un documento. Le bozze possono contenere fino a 500 righe.',
    ],
  },
  {
    numero: 13, data: '2026-12-18', codice: '251c7df',
    titolo: 'Porto e modalità di pagamento',
    note: [
      'Imposta porto e pagamento per mandante e apri la scheda cliente direttamente dalla riga.',
    ],
  },
  {
    numero: 12, data: '2026-12-17', codice: '34fd61f',
    titolo: 'Ditte mandanti',
    note: [
      'Gestisci le anagrafiche in Ditte mandanti. Il menu mostra la mandante attiva durante il lavoro.',
    ],
  },
  {
    numero: 11, data: '2026-12-17', codice: '4632ba7',
    titolo: 'Archivio documenti e modifiche protette',
    note: [
      'Consulta i documenti per mandante e modifica gli ordini. La ricerca libera e la compilazione guidata delle fasce facilitano l’inserimento. Se esci con modifiche in sospeso, puoi salvarle.',
    ],
  },
  {
    numero: 10, data: '2026-12-17', codice: 'c026f64',
    titolo: 'Ricerche da tastiera',
    note: [
      'Premi F2 per aprire la ricerca relativa al campo attivo. Aggiunti la ricerca interna dei clienti, i comandi su due barre e gli indirizzi dei referenti.',
    ],
  },
  {
    numero: 9, data: '2026-12-17', codice: '29f9b2c',
    titolo: 'Fasce di quantità e registro email',
    note: [
      'Consulta le condizioni per quantità e ritrova nel registro email le conferme e i documenti di collaudo.',
    ],
  },
  {
    numero: 8, data: '2026-12-17', codice: '8b5390b',
    titolo: 'Logo originale Agenda',
    note: [
      'Il marchio ad archi di Agenda sostituisce il logo provvisorio.',
    ],
  },
  {
    numero: 7, data: '2026-12-17', codice: 'da92dce',
    titolo: 'Colori e marchio dell’agenzia',
    note: [
      'L’interfaccia di collaudo adotta i colori e il marchio Agenda.',
    ],
  },
  {
    numero: 6, data: '2026-12-17', codice: 'c965e71',
    titolo: 'Schermata di accesso',
    note: [
      'Le istruzioni per entrare nel gestionale sono state semplificate.',
    ],
  },
  {
    numero: 5, data: '2026-12-17', codice: '5df8a09',
    titolo: 'Listini e storico commerciale',
    note: [
      'Consulta i listini e lo storico commerciale durante il lavoro sull’ordine.',
    ],
  },
  {
    numero: 4, data: '2026-12-17', codice: '6c8b71f',
    titolo: 'Order entry da tastiera e PDF',
    note: [
      'Compila l’ordine da tastiera, consulta lo storico e genera il PDF.',
    ],
  },
  {
    numero: 3, data: '2026-12-17', codice: '30ccab2',
    titolo: 'Bozze e calcolo commerciale',
    note: [
      'Salva le bozze degli ordini e verifica i calcoli commerciali in collaudo.',
    ],
  },
  {
    numero: 2, data: '2026-12-17', codice: 'cd2e8fa',
    titolo: 'Clienti e catalogo',
    note: [
      'Consulta le anagrafiche dei clienti e il catalogo articoli secondo i permessi assegnati.',
    ],
  },
  {
    numero: 1, data: '2026-12-16', codice: 'b456f75',
    titolo: 'Accesso al collaudo',
    note: [
      'Gli utenti abilitati possono accedere al gestionale e consultare i dati di collaudo.',
    ],
  },
]

const dataIt = new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'UTC' })
export const dataRilascio = (iso: string) => dataIt.format(new Date(iso))

function normalizza(testo: string) {
  return testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function cercaRilasci(ricerca: string, codiceAttuale = '') {
  const chiave = normalizza(ricerca)
  if (!chiave) return rilasci
  const numero = /^(?:v(?:ersione)?\s*)?(\d{1,3})$/.exec(chiave)
  if (numero) return rilasci.filter(r => r.numero === Number(numero[1]))
  const parole = chiave.split(/\s+/)
  return rilasci.filter(r => {
    const dataBreve = r.data.split('-').reverse().join('/')
    const testo = normalizza([r.titolo, ...r.note, r.codice || codiceAttuale,
      dataRilascio(r.data), dataBreve, r.data, 'versione ' + r.numero, 'v' + r.numero].join(' '))
    return parole.every(p => testo.includes(p))
  })
}
