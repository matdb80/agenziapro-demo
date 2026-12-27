import type {DatiBozza,RigaBozza} from './bozze'
// Fingerprint binds displayed server totals to the exact current editor input.
export const fingerprint=(d:DatiBozza)=>JSON.stringify(d)
export function insertAt<T>(rows:T[],row:T,index:number|null):{rows:T[];index:number}{
 const i=index===null?rows.length:Math.max(0,Math.min(index,rows.length))
 return {rows:[...rows.slice(0,i),row,...rows.slice(i)],index:i}
}
export type RowOrder='famiglia'|'codice'|'quantita'
const codeOrder=new Intl.Collator('it',{numeric:true})
export function sortRows(rows:RigaBozza[],articles:Record<string,{code?:string;detail?:string}>,by:RowOrder,verso:'asc'|'desc'='asc'){
 // Raggruppa prima di ordinare: codici come 0981 e 981 restano distinti.
 const groups=new Map<string|number,RigaBozza[]>()
 const missing:RigaBozza[]=[]
 for(const row of rows){
  const article=articles[row.articolo_id]
  const key=by==='quantita'?Number(row.quantita):(by==='famiglia'?article?.detail:article?.code)?.trim()
  if(!key||typeof key==='number'&&(!Number.isFinite(key)||key<0)){missing.push(row);continue}
  const group=groups.get(key)
  if(group)group.push(row)
  else groups.set(key,[row])
 }
 const direzione=verso==='asc'?1:-1
 const sorted=[...groups].sort(([a],[b])=>direzione*(by==='quantita'?Number(a)-Number(b):codeOrder.compare(String(a),String(b))))
  .flatMap(([,group])=>group).concat(missing)
 // Un comando ripetuto non invalida il calcolo né una bozza già salvata.
 return sorted.every((row,i)=>row===rows[i])?rows:sorted
}
export const money=(n:number|string,dec=2)=>Number(n).toLocaleString('it-IT',{minimumFractionDigits:dec,maximumFractionDigits:dec})+' €'
export const dateIt=(s:string)=>/^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10).split('-').reverse().join('/'):s
export function priceSource(s:string){return ({quantita:'Particolarità quantità',standard:'Listino',speciale:'Condizione speciale',promo:'Promozione',netto:'Netto concordato',manuale:'Manuale'} as Record<string,string>)[s]??s}
