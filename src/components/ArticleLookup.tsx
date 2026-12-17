import {useRef,useState,type RefObject} from 'react'
import OrderLookup,{type LookupItem} from './OrderLookup'
type Props={request:<T>(path:string,init?:RequestInit)=>Promise<T>;mandante:string;select:(a:LookupItem)=>void;disabled?:boolean;inputRef?:RefObject<HTMLInputElement|null>;label?:string}
type Articolo={id:string;codice:string;descrizione:string;famiglia:string|null}
export default function ArticleLookup({request,mandante,select,disabled,inputRef,label}:Props){
 const code=useRef<HTMLInputElement>(null),desc=useRef<HTMLInputElement>(null)
 const [mode,setMode]=useState('inizia')
 const search=(field:string)=>async (s:string,offset:number)=>{
  const path='/api/articoli?'+new URLSearchParams({mandante,offset:String(offset),[field]:s,criterio:mode})
  const page=await request<{dati:Articolo[];altre:boolean}>(path)
  return {items:page.dati.map(a=>({id:a.id,code:a.codice,name:a.descrizione,detail:a.famiglia??undefined})),more:page.altre}
 }
 return <div className="ap-finder">
  <OrderLookup label={label??'Codice articolo'} placeholder="Codice anche parziale" inputRef={inputRef??code} disabled={disabled} search={search('codice')} select={select}/>
  <label className="ap-label">Criterio descrizione<select value={mode} disabled={disabled} onChange={e=>setMode(e.target.value)}><option value="inizia">Inizia con</option><option value="contiene">Contiene</option></select></label>
  <OrderLookup key={mode} exactCode={false} label="Descrizione prodotto" placeholder="Cerca per descrizione" inputRef={desc} disabled={disabled} search={search('descrizione')} select={select}/>
 </div>
}
