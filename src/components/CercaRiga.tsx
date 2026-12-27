import {useState} from 'react'
import type {LookupItem} from './OrderLookup'
import type {RigaBozza} from '../lib/bozze'

function compatto(v:string){
 return v.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f\s.,‘’'/_-]+/g,'')
}
type Props={righe:RigaBozza[];articoli:Record<string,LookupItem>;vai:(indice:number)=>void}
export default function CercaRiga({righe,articoli,vai}:Props){
 const [testo,scrivi]=useState('')
 const termine=testo.trim().toLowerCase(),chiave=compatto(termine)
 const risultati=righe.map(({articolo_id},i)=>({i,a:articoli[articolo_id]}))
  .filter(({a})=>!termine||[a?.code,a?.name,a?.detail,a?.descrizioneFamiglia].some(v=>v&&(
    v.toLowerCase().includes(termine)||chiave&&compatto(v).includes(chiave))))
 const esatta=risultati.find(({a})=>a?.code.toLowerCase()===termine)
 const prima=esatta??risultati[0]
 return <>
  <label className="ap-label">Codice, descrizione o famiglia
   <input data-f2="focus" className="ap-dialog-input" value={testo} onChange={e=>scrivi(e.target.value)}
    onKeyDown={e=>{
     if(e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.repeat){
      e.preventDefault();e.stopPropagation()
      if(prima)vai(prima.i)
     }
    }}/>
  </label>
  <div role="status" className="ap-muted">{prima?risultati.length+' '+(risultati.length===1?'risultato':'risultati')+' · Invio per andare alla riga '+(prima.i+1):'Nessuna riga corrispondente.'}</div>
  <div className="ap-find-list">{risultati.map(({a,i})=>
   <button type="button" className="ap-secondary" key={i} onClick={()=>vai(i)}>
    <strong>{i+1}. {a?.code}</strong> {a?.name}
   </button>)}</div>
 </>
}
