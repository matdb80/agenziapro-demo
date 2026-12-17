export type Row={soglia:string;tipo:string;valore:string}
export type Fascia={soglia:number;tipo:string;valore:number}
export const tipi:Record<string,string>={netto:'Prezzo netto',sconto:'Sconto su listino',extra:'Extra sul netto'}
export const num=(v:string)=>Number(v.trim().replace(',','.'))
export const fmt=(n:number)=>String(n).replace('.',',')
const dec=(s:string)=>/^\d{1,7}([.,]\d{1,3})?$/.test(s.trim())&&num(s)>0
export const quantitaValida=(v:string)=>dec(v)&&num(v)<=9999999
export function valuta(rows:Row[]){
 const errori=rows.map(r=>{
  if(!quantitaValida(r.soglia))return 'Indica da quale quantità si applica la fascia (fino a 3 decimali).'
  if(rows.filter(x=>num(x.soglia)===num(r.soglia)).length>1)return 'Questa quantità è già usata. Scegli un altro inizio.'
  if(r.tipo==='netto')return dec(r.valore)?'':'Inserisci il prezzo unitario positivo (fino a 3 decimali).'
  return /^\d{1,2}([.,]\d{1,2})?$/.test(r.valore.trim())&&num(r.valore)>0?'':'Inserisci uno sconto tra 0,01 e 99,99%.'
 })
 const fasce=rows.map(r=>({tipo:r.tipo,soglia:num(r.soglia),valore:num(r.valore)})).sort((a,b)=>a.soglia-b.soglia)
 return {fasce,errori,ok:!errori.some(Boolean)}
}
export function applicata(fasce:Fascia[],q:number){
 return fasce.reduce<Fascia|undefined>((best,r)=>q>=r.soglia&&(!best||r.soglia>best.soglia)?r:best,undefined)
}
export function prezzo(f:Fascia,listino:number|undefined,sconto:number){
 if(f.tipo==='netto')return f.valore
 if(listino==null)return null
 const sconta=(milli:number,pct:number)=>Math.round(milli*(10000-Math.round(pct*100))/10000)
 const base=Math.round(listino*1000)
 return sconta(f.tipo==='extra'?sconta(base,sconto):base,f.valore)/1000
}
