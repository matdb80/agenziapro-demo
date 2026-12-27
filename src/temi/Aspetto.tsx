import {useEffect, useRef, useState} from 'react'
import {Check, CalendarDays, Pause, Play, Palette, Waves} from 'lucide-react'
import type {RequestApp} from '../lib/documenti'
import {effettiTema, temi, titoliTema, type Aspetto, type Stagione, type Tema} from '../lib/aspetto'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '../components/ui/dialog'
import {Paesaggio} from './Paesaggio'
import './aspetto.css'

type Opzioni = {
  valore: Aspetto
  cambia: (v: Aspetto)=>void
  attuale: Stagione
  fermo?: boolean
}

export function SceltaTema({valore,cambia,attuale,fermo=false}:Opzioni) {
 const auto=valore.tema==='auto'
 return <fieldset className="at-scelta" disabled={fermo}>
  <legend className="at-nascosto">Preferenze di aspetto</legend>
  <div className="at-opzioni">
   {temi.map(t=><button type="button" className="at-tessera" data-aptema={t} key={t} aria-pressed={valore.tema===t}
    onClick={()=>cambia({...valore,tema:t})}>
    <span className="at-illustrazione"><Paesaggio tema={t} mini/>{valore.tema===t&&<span className="at-visto"><Check size={14} strokeWidth={3}/></span>}</span>
    <strong>{titoliTema[t]}</strong></button>)}
  </div>
  <label className="at-switch"><CalendarDays size={19}/><span><b>Segui le stagioni</b>
    <small>Stagione attuale in Italia · {titoliTema[attuale]}</small></span>
   <input type="checkbox" role="switch" aria-label="Segui le stagioni" checked={auto}
    onChange={e=>cambia({...valore,tema:e.target.checked?'auto':attuale})}/></label>
  <label className="at-switch"><Waves size={19}/><span><b>Animazioni di sfondo</b>
   <small className="at-normale">Si fermano durante la compilazione degli ordini.</small>
   <small className="at-ridotto">Il dispositivo ha attivato la riduzione del movimento.</small></span>
   <input type="checkbox" role="switch" aria-label="Animazioni di sfondo" checked={valore.movimento}
     onChange={e=>cambia({...valore,movimento:e.target.checked})}/></label>
 </fieldset>
}

export function Copertina({tema,animato,mini=false,children}:{tema:Tema;animato:boolean;mini?:boolean;children?:React.ReactNode}){
 return <div className={'at-copertina'+(mini?' at-compatta':'')} data-aptema={tema}>
    <Paesaggio tema={tema} animato={animato}/>
    <div className="at-velo" aria-hidden="true"/>
    {children}
 </div>
}

type Profilo = {
 nome:string
 attuale:Stagione
 aspetto:Aspetto
 applica:(p:Aspetto)=>void
 request:RequestApp
 pausa:boolean
 ferma:(v:boolean)=>void
 visibile:boolean
}
export function ProfiloAspetto({nome,attuale,aspetto,applica,request,pausa,ferma,visibile}:Profilo){
 const [aperto,apri]=useState(false)
 const [valore,imposta]=useState(aspetto)
 const [stato,setStato]=useState<'carica'|'salva'|'pronto'|'errore'>('pronto')
 const [errore,segnala]=useState('')
 const pulsante=useRef<HTMLButtonElement>(null)
 const invio=useRef(false)
 useEffect(()=>{
   if(!aperto)return
   let attivo=true
   void request<Aspetto>('/api/aspetto').then(d=>{
    if(attivo){imposta(d);setStato('pronto')}
   }).catch(()=>{if(attivo){setStato('errore');segnala('Impossibile leggere le preferenze. Riapri il profilo per riprovare.')}})
   return ()=>{attivo=false}
 },[aperto,request])
 async function salva(){
   if(invio.current||stato!=='pronto')return
   invio.current=true;setStato('salva');segnala('')
   try{
    const dati=await request<Aspetto>('/api/aspetto',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(valore)})
    applica(dati);ferma(false);apri(false)
   }catch(e){segnala(e instanceof Error?e.message:'Impossibile salvare il tema.')}
   finally{invio.current=false;setStato('pronto')}
 }
 const tema=valore.tema==='auto'?attuale:valore.tema
 const etichetta=pausa?'Riprendi animazione':'Pausa animazione'
 return <>
  {visibile&&aspetto.movimento&&<button type="button" className="ap-icon-btn at-normale" aria-label={etichetta}
    data-tooltip={etichetta} onClick={()=>ferma(!pausa)}>{pausa?<Play size={17}/>:<Pause size={17}/>}</button>}
  <button type="button" ref={pulsante} className="at-profilo" aria-label="Il mio profilo · Aspetto"
    aria-haspopup="dialog" data-tooltip="Il mio profilo · Aspetto" onClick={()=>{imposta(aspetto);segnala('');setStato('carica');apri(true)}}>
   <Palette size={18}/><span>Aspetto</span>
  </button>
  <Dialog open={aperto} onOpenChange={v=>{if(!invio.current)apri(v)}}>
   <DialogContent className="ap-dialog at-dialog" onCloseAutoFocus={e=>{e.preventDefault();pulsante.current?.focus()}}>
    <DialogTitle>Il mio profilo · Aspetto</DialogTitle>
    <DialogDescription>{nome} · La scelta vale per tutte le tue mandanti.</DialogDescription>
    <Copertina tema={tema} animato={valore.movimento&&stato==='pronto'} mini><div className="at-scritta" aria-live="polite">
      <strong>{titoliTema[tema]}</strong><span>{effettiTema[tema]}</span>
    </div></Copertina>
    <SceltaTema valore={valore} cambia={imposta} attuale={attuale} fermo={stato!=='pronto'}/>
    {errore&&<div role="alert" className="ap-error">{errore}</div>}
    <div className="ap-actions"><button className="ap-secondary" disabled={stato==='salva'} onClick={()=>apri(false)}>Annulla</button>
     <button className="ap-primary" disabled={stato!=='pronto'} onClick={()=>void salva()}>
      {stato==='salva'?'Salvataggio…':stato==='carica'?'Caricamento…':'Salva preferenze'}</button>
    </div>
   </DialogContent>
  </Dialog>
 </>
}
