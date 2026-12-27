export const tipiSegnalazione={errore:'Errore',miglioramento:'Miglioramento',funzione:'Nuova funzione'}
export const statiSegnalazione={
 nuova:'Nuova',da_pianificare:'Da pianificare',in_lavorazione:'In lavorazione',risolta_collaudo:'Risolta in collaudo',
 rilasciata:'Rilasciata',duplicata:'Duplicata',non_riproducibile:'Non riproducibile'
}
export type Stato=keyof typeof statiSegnalazione
export type Tipo=keyof typeof tipiSegnalazione
export type Contesto={pagina:string;mandante_id:string|null;cliente:string;ordine:string}
export type Invio=Contesto & {id:string;tipo:Tipo;criticita:'normale'|'bloccante';titolo:string;descrizione:string;immagine:string|null}
export type Ticket=Omit<Invio,'immagine'> & {
 numero:string;autore:string;creata_il:string;aggiornata_il:string;mandante:string|null;stato:Stato;revisione:number;
 allegata:boolean;avvisata:boolean;esportazioni:number|null;modificabile:boolean
}
export type Inedite={totale:number;fino:string}
export type Selezione={modo:'inedite';fino:string;escluse:string[]}|{modo:'scelte';ids:string[]}|{modo:'elenco';stato:string;criticita:string}
export type Elenco={dati:Ticket[];altre:boolean;gestore:boolean}
export const codiceTicket=(numero:string)=>'AP-'+numero.padStart(6,'0')
export const MAX_IMMAGINE=300*1024
