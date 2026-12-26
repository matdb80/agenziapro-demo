import {useRef,type RefObject} from 'react'
import OrderLookup,{type LookupItem} from './OrderLookup'
type Props={request:<T>(path:string,init?:RequestInit)=>Promise<T>;mandante:string;select:(a:LookupItem)=>void;disabled?:boolean;inputRef?:RefObject<HTMLInputElement|null>;label?:string}
type Articolo={id:string;codice:string;descrizione:string;famiglia:string|null;descrizione_famiglia:string|null}
export default function ArticleLookup({request,mandante,select,disabled,inputRef,label}:Props){
 const code=useRef<HTMLInputElement>(null)
 const search=async (q:string,offset:number)=>{
  const path='/api/articoli?'+new URLSearchParams({mandante,offset:String(offset),q})
  const page=await request<{dati:Articolo[];altre:boolean}>(path)
  return {items:page.dati.map(a=>({id:a.id,code:a.codice,name:a.descrizione,detail:a.famiglia??undefined,descrizioneFamiglia:a.descrizione_famiglia})),more:page.altre}
 }
 return <div className="ap-finder ap-single">
  <OrderLookup label={label??'Codice o descrizione articolo'} placeholder="Cerca anche una parte del codice, della descrizione o della famiglia" inputRef={inputRef??code} disabled={disabled} search={search} select={select}/>
 </div>
}
