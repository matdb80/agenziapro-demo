import {useEffect,useRef,useState} from 'react'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './ui/dialog'
import OrderLookup,{type LookupItem} from './OrderLookup'
import {cercaClienti} from '../lib/ricerca'

type Props={mandante:string;clienti:boolean;request:<T>(path:string)=>Promise<T>}
export default function RicercaRapida({mandante,clienti,request}:Props){
 const [open,show]=useState(false),[selected,choose]=useState<LookupItem>()
 const ref=useRef<HTMLInputElement>(null)
 useEffect(()=>{
  function search(e:KeyboardEvent){
   if(document.querySelector('[data-seg-dialog]')||e.key!=='F2'||e.defaultPrevented||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey)return
   e.preventDefault()
   if(e.repeat)return
   const dialog=document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]')
   const scope=dialog??document.querySelector<HTMLElement>('.ap-content')
   if(!scope)return
   const active=document.activeElement
   const nearest=active&&scope.contains(active)?active.closest('.ap-lookup'):null
   const selector='[data-f2]:enabled'
   const action=nearest?.querySelector<HTMLElement>(selector)
    ??(active instanceof HTMLInputElement&&scope.contains(active)&&active.matches(selector)?active:null)
    ??scope.querySelector<HTMLElement>('.ap-finder [data-f2]:enabled')
    ??scope.querySelector<HTMLElement>(selector)
   if(action instanceof HTMLInputElement){
    action.focus();action.select()
   }else if(action)action.click()
   else if(!dialog&&clienti){choose(undefined);show(true)}
  }
  window.addEventListener('keydown',search)
  return()=>window.removeEventListener('keydown',search)
 },[clienti])
 return <Dialog open={open} onOpenChange={show}>
  <DialogContent className="ap-dialog" onOpenAutoFocus={e=>{e.preventDefault();ref.current?.closest('.ap-lookup')?.querySelector<HTMLButtonElement>('[data-f2]')?.click()}}>
    <DialogTitle>Ricerca clienti</DialogTitle>
    <DialogDescription>Solo consultazione. La scheda su cui stai lavorando non cambia.</DialogDescription>
    <OrderLookup label="Cliente" placeholder="Anche una parte del nome" inputRef={ref} search={cercaClienti(request,mandante,false)} select={choose}/>
    {selected&&<p>{selected.code} · {selected.name} · {selected.detail}</p>}
    <button data-seg-cliente={selected?.code} className="ap-secondary" onClick={()=>show(false)}>Chiudi</button>
  </DialogContent>
 </Dialog>
}
