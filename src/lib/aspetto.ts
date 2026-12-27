export const temi = ['agenda','inverno','primavera','estate','autunno'] as const
export type Tema = typeof temi[number]
export type Stagione = Exclude<Tema,'agenda'>
export type Aspetto = {tema: Tema|'auto'; movimento: boolean; versione: number}
export const istituzionale: Aspetto = {tema:'agenda',movimento:true,versione:0}
export const titoliTema = {agenda:'Agenda',inverno:'Inverno',primavera:'Primavera',estate:'Estate',autunno:'Autunno'}
export const effettiTema = {
 agenda:'Archi di luce',inverno:'Fiocchi di neve',primavera:'Petali al vento',
 estate:'Nuvole e riflessi',autunno:'Foglie in caduta'
}
const meseItalia = new Intl.DateTimeFormat('it-IT',{month:'numeric',timeZone:'Europe/Rome'})
export function stagione(data: Date = new Date()): Stagione {
 const mese = Number(meseItalia.format(data))
 if (mese < 3 || mese === 12) return 'inverno'
 if (mese < 6) return 'primavera'
 if (mese < 9) return 'estate'
 return 'autunno'
}
