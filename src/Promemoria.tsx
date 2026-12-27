import {createContext,useContext,useRef,useState,type ReactNode} from 'react'
import {BellPlus,Send} from 'lucide-react'
import {Dialog,DialogContent,DialogDescription,DialogTitle} from './components/ui/dialog'
import {useRead} from './hooks/useRead'
import type {OriginePromemoria,AnteprimaPromemoria} from './lib/promemoria'
import './promemoria.css'

type Request=<T>(path:string,init?:RequestInit)=>Promise<T>
type Scelta={origine:OriginePromemoria;pulsante:HTMLButtonElement}
const Apri=createContext<((s:Scelta)=>void)|null>(null)
export function Promemoria({origine,label,disabled=false}:{origine?:OriginePromemoria;label:string;disabled?:boolean}){
 const apri=useContext(Apri)
 if(!apri)return null
 const titolo=origine?'Aggiungi al promemoria · '+label:'Salva la bozza per aggiungere '+label+' al promemoria'
 return <button type="button" className="ap-icon-btn ap-prom-trigger" data-tooltip={titolo} aria-label={titolo}
  disabled={disabled||!origine} aria-haspopup="dialog" onKeyDown={e=>{if(['Enter',' '].includes(e.key))e.stopPropagation()}}
  onClick={e=>{e.stopPropagation();if(origine)apri({origine,pulsante:e.currentTarget})}}>
  <BellPlus size={17} aria-hidden="true"/>
 </button>
}
export function GestionePromemoria({mandante,request,children}:{mandante?:string;request:Request;children:ReactNode}){
 const [scelta,apri]=useState<Scelta>()
 return <Apri.Provider value={mandante?apri:null}>
  {children}
  {mandante&&scelta&&<Finestra mandante={mandante} scelta={scelta} request={request} chiudi={()=>apri(undefined)}/>}
 </Apri.Provider>
}

const esiti={
 simulata:'Simulazione completata. Nessuna email spedita.',
 accettata:'Il servizio email ha accettato il promemoria.',
 errore:'Il servizio email ha rifiutato il messaggio. Riapri il promemoria per riprovare.',
 incerto:'Esito incerto. Verifica con il destinatario prima di ripetere l’invio.'
}
function Finestra({mandante,scelta,request,chiudi}:{mandante:string;scelta:Scelta;request:Request;chiudi:()=>void}){
 const query=new URLSearchParams({mandante})
 for(const [k,v] of Object.entries(scelta.origine))if(v!=null)query.set(k,String(v))
 const path='/api/promemoria?'+query
 const {data,error}=useRead<AnteprimaPromemoria>(request,path)
 const [nome,modifica]=useState<string>(),[utente,seleziona]=useState(''),[note,scrivi]=useState('')
 const [busy,attendi]=useState(false),[errore,mostra]=useState(''),[esito,risposta]=useState<keyof typeof esiti>()
 const lock=useRef(false)
 const cliente=nome??data?.cliente??''
 const destinatario=utente||(data?.destinatari.length===1?data.destinatari[0].id:'')
 const valido=!!(data&&cliente.trim()&&note.trim()&&destinatario)
 async function invia(){
  if(!data||!valido||lock.current)return
  lock.current=true;attendi(true);mostra('')
  try{
   const r=await request<{stato:keyof typeof esiti}>(path,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:crypto.randomUUID(),cliente,note,destinatario,confermato:true,modalita:data.modalita,versione:data.versione})})
   risposta(r.stato)
  }catch(e){
   if(e instanceof Error&&'risposta' in e&&e.risposta){mostra(e.message);lock.current=false}
   else risposta('incerto')
  }finally{attendi(false)}
 }
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)chiudi()}}>
  <DialogContent className="ap-dialog ap-prom" showCloseButton={!busy} onCloseAutoFocus={e=>{e.preventDefault();scelta.pulsante.focus()}}
   onPointerDownOutside={e=>{if(busy||note||nome!==undefined)e.preventDefault()}}>
   <DialogTitle><BellPlus size={21}/> Aggiungi al promemoria</DialogTitle>
   <DialogDescription>{data?data.mandante+' · '+(data.modalita==='simulata'?'Simulazione senza spedizione email':'Invio email al destinatario selezionato'):'Promemoria interno'}</DialogDescription>
   {!data&&!error&&<p role="status">Caricamento riferimenti…</p>}
   {data&&<>
    <div className="ap-prom-rif"><small>Riferimenti oggetto</small>
     {data.riferimenti.map((r,i)=><div key={i}>{r}</div>)}
    </div>
    <fieldset disabled={busy||!!esito} className="ap-prom-fields">
     <label className="ap-label">Cliente<input required maxLength={400} value={cliente} placeholder="Nome o ragione sociale" onChange={e=>modifica(e.target.value)}/></label>
     <label className="ap-label">Destinatario<select required value={destinatario} onChange={e=>seleziona(e.target.value)}>
      {!destinatario&&<option value="">Seleziona un utente</option>}
      {data.destinatari.map(d=><option key={d.id} value={d.id}>{d.nome}{d.personale?' (tu)':''}</option>)}
     </select></label>
     {!data.destinatari.length&&<p className="ap-warning">Nessun utente abilitato con email verificata per questa mandante.</p>}
     <label className="ap-label">Note / Cosa c’è da fare<textarea rows={4} maxLength={4000} required placeholder="Descrivi l’azione richiesta…" value={note} onChange={e=>scrivi(e.target.value)}/></label>
    </fieldset>
   </>}
   {(error||errore)&&<p role="alert" className="ap-error">{error||errore}</p>}
   {esito&&<p role="status" className={esito==='accettata'||esito==='simulata'?'ap-success':'ap-warning'}>{esiti[esito]}</p>}
   <div className="ap-actions">
    <button type="button" className="ap-secondary" disabled={busy} onClick={chiudi}>{esito||error?'Chiudi':'Annulla'}</button>
    {data&&!esito&&<button type="button" className="ap-primary" disabled={busy||!valido} onClick={()=>void invia()}>
     <Send size={16}/>{busy?'Attendere…':data.modalita==='simulata'?'Simula invio':'Invia promemoria'}
    </button>}
   </div>
  </DialogContent>
 </Dialog>
}
