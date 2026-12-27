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

type Condizione={tipo:string;valore:number;soglia:number|null;dal:string|null;al:string|null}
export function verificaFasce(fasce:Fascia[],listino:number|null|undefined,sconto:number,regole:Condizione[],giorno:string,salvate:Fascia[]=[]){
 const problemi=new Map<number,string>()
 let limite=prezzo({tipo:'sconto',valore:sconto,soglia:0},listino??undefined,0)
 const euro=(n:number)=>n.toLocaleString('it-IT',{minimumFractionDigits:3})+' €'
 for(const [i,f] of fasce.entries()){
  if(!listino||limite==null||limite<=0){
   problemi.set(f.soglia,'Manca un prezzo base valido per il '+giorno.slice(0,4)+'.')
   continue
  }
  const fine=fasce[i+1]?.soglia??Infinity
  for(const r of regole){
   if(r.tipo==='minima'||(r.dal&&r.dal>giorno)||(r.al&&r.al<giorno)||(r.soglia??0)>=fine)continue
   const valore=r.tipo==='promo_pct'?r.valore+sconto:r.valore
   const tipo=r.tipo==='speciale_pct'?'extra':r.tipo==='promo_pct'?'sconto':'netto'
   const n=prezzo({tipo,valore,soglia:0},listino,sconto)
   if(n!=null&&n>0)limite=Math.min(limite,n)
  }
  const nuovo=prezzo(f,listino,sconto)
  if(nuovo==null||nuovo<=0||nuovo>=limite){
   problemi.set(f.soglia,'Il netto deve essere positivo e inferiore a '+euro(limite)+' in tutta la fascia.')
   continue
  }
  const precedenti=salvate.filter(p=>p.soglia<=f.soglia).map(p=>prezzo(p,listino,sconto)??0).filter(n=>n>0)
  const prima=Math.min(...precedenti)
  if(nuovo>prima)problemi.set(f.soglia,'Questa modifica supera il netto già salvato di '+euro(prima)+'.')
  limite=nuovo
 }
 // Una rimozione totale resta un'azione esplicita, confermata separatamente.
 if(fasce.length&&listino){
  const base=prezzo({tipo:'sconto',valore:sconto,soglia:0},listino,0)!
  const soglie=[...new Set([...salvate,...fasce].map(f=>f.soglia))].sort((a,b)=>a-b)
  const minimo=(righe:Fascia[],q:number)=>Math.min(base,...righe.filter(r=>r.soglia<=q)
   .map(r=>prezzo(r,listino,sconto)??0).filter(v=>v>0))
  for(const [i,q] of soglie.entries()){
   const prima=minimo(salvate,q),dopo=minimo(fasce,q)
   if(dopo<=prima)continue
   const ref=applicata(fasce,q)??fasce[0]
   const intervallo=soglie[i+1]?' fino a '+fmt(soglie[i+1])+' esclusi':' in poi'
   if(!problemi.has(ref.soglia))problemi.set(ref.soglia,'Da '+fmt(q)+intervallo+' il netto passerebbe da '+euro(prima)+' a '+euro(dopo)+'. Mantieni o migliora il prezzo precedente.')
  }
 }
 return problemi
}
