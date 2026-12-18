import {useEffect,useState} from 'react'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import {salvaModalita,type Modalita} from './lib/anagrafiche'

type Props={
  mandante:string; scrivi:boolean
  request:<T>(path:string,init?:RequestInit)=>Promise<T>
  elenco:Modalita[]; aggiorna:(v:Modalita[])=>void
  chiudi:()=>void; scegli?:(v:string)=>void
}
type Form={id:string|null;revisione:number|null;descrizione:string;attiva:boolean}
const nuova:Form={id:null,revisione:null,descrizione:'',attiva:true}
const messaggio=(e:unknown)=>e instanceof Error?e.message:'Elenco pagamenti non disponibile.'
export default function Pagamenti({mandante,scrivi,request,elenco,aggiorna,chiudi,scegli}:Props){
  const [form,setForm]=useState<Form|null>(null)
  const [filtro,setFiltro]=useState('')
  const [carica,setCarica]=useState(true)
  const [inCorso,setInCorso]=useState(false)
  const [errore,setErrore]=useState('')
  const [esito,setEsito]=useState('')
  const url='/api/pagamenti?mandante='+encodeURIComponent(mandante)
  useEffect(()=>{
    let attivo=true
    void request<{dati:Modalita[]}>(url).then(r=>{if(attivo)aggiorna(r.dati)})
      .catch(e=>{if(attivo)setErrore(messaggio(e))}).finally(()=>{if(attivo)setCarica(false)})
    return ()=>{attivo=false}
  },[url,request,aggiorna])
  function modifica(v:Form|null){setForm(v);setErrore('');setEsito('')}
  async function salva(usa=false){
    if(!form||!scrivi||inCorso)return
    const dati=salvaModalita.safeParse(form)
    if(!dati.success){setErrore('Inserisci la descrizione della modalità.');return}
    setInCorso(true);setErrore('')
    try{
      const r=await request<{id:string;dati:Modalita[]}>(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(dati.data)})
      aggiorna(r.dati)
      const scelta=r.dati.find(x=>x.id===r.id)
      if(usa&&scelta?.attiva&&scegli){scegli(scelta.descrizione);chiudi();return}
      setForm(null);setFiltro('');setEsito('Modalità salvata: '+dati.data.descrizione+'.')
    }catch(e){setErrore(messaggio(e))}finally{setInCorso(false)}
  }
  const elencoVisibile=elenco.filter(x=>x.descrizione.toLowerCase().includes(filtro.trim().toLowerCase()))
  const comandi=<div className="ap-actions">
    {form?<><button type="button" className="ap-secondary" disabled={inCorso} onClick={()=>modifica(null)}>Annulla</button>
      <button type="button" className="ap-primary" disabled={inCorso} onClick={()=>void salva()}>Salva modalità</button>
      {scegli&&form.attiva&&<button type="button" className="ap-primary" disabled={inCorso} onClick={()=>void salva(true)}>Salva e seleziona</button>}</>
      :<><button type="button" className="ap-secondary" onClick={chiudi}>Chiudi</button>
      {scrivi&&<button type="button" className="ap-primary" disabled={carica} onClick={()=>modifica(nuova)}>+ Nuova modalità</button>}</>}
  </div>
  return <Dialog open onOpenChange={v=>{
    if(!v&&!inCorso){if(form)modifica(null);else chiudi()}
  }}>
    <DialogContent className="ap-dialog">
      <DialogTitle>{form?(form.id?'Modifica modalità':'Nuova modalità'):'Modalità di pagamento'}</DialogTitle>
      <DialogDescription>Elenco della mandante selezionata. Le modifiche non cambiano le condizioni già salvate su clienti e ordini.</DialogDescription>
      {comandi}
      {errore&&<p role="alert" className="ap-error">{errore}</p>}
      {esito&&<p role="status" className="ap-current">{esito}</p>}
      {form?<div className="space-y-4">
        <label className="ap-label">Descrizione
          <input autoFocus disabled={inCorso} value={form.descrizione} maxLength={200} onChange={e=>setForm({...form,descrizione:e.target.value})}/>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" disabled={inCorso} checked={form.attiva} onChange={e=>setForm({...form,attiva:e.target.checked})}/>Disponibile per nuove selezioni</label>
      </div>:<>
        <label className="ap-label">Cerca modalità<input value={filtro} onChange={e=>setFiltro(e.target.value)}/></label>
        <div className="max-h-[42vh] overflow-y-auto" aria-busy={carica}>
          {carica?<p>Caricamento…</p>:elencoVisibile.length===0?<p>Nessuna modalità trovata.</p>:elencoVisibile.map(v=>
            <div key={v.id} className="flex flex-wrap items-center gap-2 border-b py-2">
              <div className="min-w-[140px] flex-1 break-words">{v.descrizione}{!v.attiva&&<small className="block">Non attiva</small>}</div>
              {scrivi&&<button type="button" className="ap-secondary" onClick={()=>modifica(v)}>Modifica</button>}
              {scegli&&v.attiva&&<button type="button" className="ap-secondary" onClick={()=>{scegli(v.descrizione);chiudi()}}>Seleziona</button>}
            </div>)}
        </div></>}
      {comandi}
    </DialogContent>
  </Dialog>
}
