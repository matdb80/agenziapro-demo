import type {DatiBozza} from './bozze'
// Fingerprint binds displayed server totals to the exact current editor input.
export const fingerprint=(d:DatiBozza)=>JSON.stringify(d)
export function insertAt<T>(rows:T[],row:T,index:number|null):{rows:T[];index:number}{
 const i=index===null?rows.length:Math.max(0,Math.min(index,rows.length))
 return {rows:[...rows.slice(0,i),row,...rows.slice(i)],index:i}
}
export const money=(n:number|string,dec=2)=>Number(n).toLocaleString('it-IT',{minimumFractionDigits:dec,maximumFractionDigits:dec})+' €'
export const dateIt=(s:string)=>/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10).split('-').reverse().join('/'):s
export function priceSource(s:string){return ({quantita:'Particolarità quantità',standard:'Listino',speciale:'Condizione speciale',promo:'Promozione',netto:'Netto concordato',manuale:'Manuale'} as Record<string,string>)[s]??s}
