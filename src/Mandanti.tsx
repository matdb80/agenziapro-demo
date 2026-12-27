import {useEffect,useRef,useState} from 'react'
import {Building2,Check,ChevronRight,MapPin,Plus,Save,Search,Undo2} from 'lucide-react'
import {campiDitta,datiDitta,nuovaDitta,obbligatorio,type CampoDitta,type DatiDitta,type Mandante,type SchedaDitta} from './lib/mandanti'
import {leggiLogo} from './lib/logo-mandante'
import {useUscita} from './lib/uscita'

type Props={
 ditte:Mandante[]; scelta:string
 request:<T>(path:string,init?:RequestInit)=>Promise<T>
 bloccaNavigazione:(occupato:boolean)=>void
 aggiorna:(ditte:Mandante[])=>void
 seleziona:(id:string)=>void
}
type Form={id:string|null;logo?:string|null;revisione:number|null;dati:DatiDitta}
const normalizza=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[\s.,'’/_-]+/g,'')
const messaggio=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita. Riprova.'
const gruppi=[
 ['Dati aziendali',['nome','codice','settore','partita_iva','codice_fiscale','sdi']],
 ['Sede',['indirizzo','cap','citta','provincia']],
 ['Contatti',['referente','telefono','email','email_ordini','pec']],
 ['Condizioni commerciali',['porto','pagamento','note']],
] as const

export default function Mandanti({ditte,scelta,request,bloccaNavigazione,aggiorna,seleziona}:Props){
 const [termine,cerca]=useState(''),[form,apri]=useState<Form>()
 const [errore,segnala]=useState(''),[salvata,conferma]=useState(''),[busy,attendi]=useState(false)
 const [elabora,elaborazione]=useState(false)
 const [invalidi,indica]=useState<Partial<Record<CampoDitta,string>>>({})
 const lock=useRef(false),scheda=useRef<HTMLFormElement>(null)
 const gestore=ditte.some(d=>d.gestisci)
 const nuova=!form?.id
 const corrente=ditte.find(d=>d.id===scelta)
 const esito=ditte.find(d=>d.id===salvata)
 const q=normalizza(termine)
 const elenco=ditte.filter(d=>!termine.trim()||[d.nome,d.codice].some(s=>s.toLowerCase().includes(termine.trim().toLowerCase())||!!q&&normalizza(s).includes(q)))
 useEffect(()=>{
  if(!form)return
  const stop=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
  window.addEventListener('beforeunload',stop)
  return()=>window.removeEventListener('beforeunload',stop)
 },[form])
 function chiudi(){
  apri(undefined);indica({});segnala('');bloccaNavigazione(false)
  window.scrollTo(0,0)
 }
 async function modifica(id?:string){
  if(lock.current)return
  lock.current=true;bloccaNavigazione(true);conferma('');segnala('');attendi(true)
  try{
   const record=id?await request<SchedaDitta>('/api/mandanti/'+id+'?logo=1'):null
   apri({id:record?.id??null,logo:record?.logo,revisione:record?.revisione??null,dati:{...nuovaDitta(),...record?.dati}})
   window.scrollTo(0,0)
   requestAnimationFrame(()=>scheda.current?.querySelector<HTMLInputElement>('[name=nome]')?.focus({preventScroll:true}))
  }catch(e){segnala(messaggio(e));bloccaNavigazione(false)}
  finally{lock.current=false;attendi(false)}
 }
 async function caricaLogo(file:File){
  if(!form||lock.current)return
  lock.current=true;elaborazione(true);segnala('')
  try{
   const logo=await leggiLogo(file)
   apri({...form,logo})
  }catch(e){segnala(messaggio(e))}
  finally{lock.current=false;elaborazione(false)}
 }
 async function salva(esci?:()=>void){
  if(!form||lock.current)return
  const verificati=datiDitta.safeParse(form.dati)
  if(!verificati.success){
   const problemi:Partial<Record<CampoDitta,string>>={}
   for(const issue of verificati.error.issues)problemi[issue.path[0] as CampoDitta]??=issue.message
   indica(problemi);segnala('Controlla i campi evidenziati prima di salvare.')
   requestAnimationFrame(()=>scheda.current?.querySelector<HTMLInputElement>('[aria-invalid=true]')?.focus())
   return
  }
  lock.current=true;attendi(true);segnala('');indica({})
  try{
   const r=await request<{id:string;ditte:Mandante[]}>('/api/mandanti'+(form.id?'/'+form.id:''),{
    method:nuova?'POST':'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({dati:verificati.data,revisione:form.revisione,logo:form.logo})
   })
   aggiorna(r.ditte);conferma(r.id);cerca('');chiudi();esci?.()
  }catch(e){segnala(messaggio(e));window.scrollTo(0,0)}
  finally{lock.current=false;attendi(false)}
 }
 useUscita(form?{nome:nuova?'Nuova mandante':'Mandante · '+ditte.find(d=>d.id===form.id)?.nome,occupato:busy||elabora,salva:esci=>void salva(esci)}:null)
 const azioni=<div className="ap-actions">
  <button className="ap-primary" type="submit" disabled={busy||elabora}><Save size={16}/> {busy?'Salvataggio…':'Salva mandante'}</button>
  <button className="ap-secondary" type="button" disabled={busy||elabora} onClick={chiudi}><Undo2 size={16}/> Annulla senza salvare</button>
 </div>
 const avviso=errore&&<div role="alert" className="ap-error">{errore}</div>
 if(form){
  const dati=form.dati
  function campo(k:CampoDitta){
   const [,nome,maxLength]=campiDitta.find(c=>c[0]===k)!
   const props={name:k,maxLength,required:obbligatorio(k),value:dati[k],readOnly:k==='codice'&&!nuova,
    'aria-invalid':!!invalidi[k],'aria-describedby':invalidi[k]?'err-'+k:undefined,
    onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
     const v=e.target.value
     apri({...form!,dati:{...dati,[k]:['codice','sdi','provincia','codice_fiscale'].includes(k)?v.toUpperCase():v}})
     if(invalidi[k])indica({...invalidi,[k]:undefined})
    }}
   return <div key={k} className={'ap-label ap-ditta-'+k}>
    <label htmlFor={'ditta-'+k}>{nome}{obbligatorio(k)?' *':''}</label>
    {k==='note'?<textarea {...props} id={'ditta-'+k} rows={3}/>:<input {...props} id={'ditta-'+k}
      type={['email_ordini','email','pec'].includes(k)?'email':k==='telefono'?'tel':'text'}
      inputMode={k==='partita_iva'?'numeric':undefined}
      placeholder={k==='codice'&&nuova?'Automatico se vuoto':k==='partita_iva'?'11 cifre':undefined}/>}
    {invalidi[k]&&<span className="ap-ditta-errore" id={'err-'+k}>{invalidi[k]}</span>}
   </div>
  }
  const indirizzo=[dati.indirizzo,dati.cap,dati.citta,dati.provincia].filter(Boolean).join(', ')
  return <form className="ap-ditte" ref={scheda} noValidate onSubmit={e=>{e.preventDefault();void salva()}}>
   <div className="ap-page-heading"><div><div className="ap-eyebrow">Ditte mandanti</div>
    <h1>{nuova?'Nuova mandante':'Modifica mandante · '+form.dati.codice}</h1>
    <p>{nuova?'Inserisci una sigla o lascia il codice vuoto per assegnarlo in automatico.':'Il codice resta invariato per conservare i collegamenti con gli archivi.'} * Campi obbligatori.</p>
   </div>{azioni}</div>
   {avviso}
   {gruppi.map(([titolo,chiavi])=><section className="ap-panel" key={titolo}>
    <h2 className="ap-panel-title">{titolo}
     {titolo==='Sede'&&dati.indirizzo.trim()&&(dati.citta.trim()||dati.cap.trim())&&<a href={'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(indirizzo)} target="_blank" rel="noopener noreferrer" className="ap-text-btn"><MapPin size={16}/> Mappa</a>}
    </h2>
    <fieldset disabled={busy||elabora} className="ap-ditta-grid" aria-label={titolo}>
     {titolo==='Dati aziendali'&&<div className="ap-logo-mandante">
      <div className="ap-anteprima-logo">{form.logo?<img src={form.logo} alt="Logo mandante"/>:<Building2 size={30} aria-hidden="true"/>}</div>
      <div><strong>Logo mandante</strong>
       <p className="ap-muted" role="status">{elabora?'Preparazione logo…':'PNG, JPG o WebP fino a 8 MB. Il logo viene salvato con la scheda.'}</p>
       <div className="ap-actions">
        <label className="ap-secondary ap-logo-file">{form.logo?'Sostituisci logo':'Carica logo'}
         <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
          const file=e.target.files?.[0];e.target.value='';if(file)void caricaLogo(file)
         }}/>
        </label>
        {form.logo&&<button type="button" className="ap-text-btn" onClick={()=>apri({...form,logo:null})}>Rimuovi logo</button>}
       </div>
      </div>
     </div>}
     {chiavi.map(campo)}
     {titolo==='Dati aziendali'&&<label className="ap-ditta-stato"><input type="checkbox" checked={dati.attiva} onChange={e=>apri({...form,dati:{...dati,attiva:e.target.checked}})}/>
       <b>Mandante attiva</b> <span>Se sospesa, gli ordini restano consultabili ma non puoi salvare nuove bozze o revisioni.</span></label>}
    </fieldset>
   </section>)}
   {azioni}
  </form>
 }
 return <div className="ap-ditte">
  <div className="ap-page-heading"><div><div className="ap-eyebrow">Anagrafiche</div><h1>Ditte mandanti</h1>
    <p>{gestore?'Apri una scheda per modificarla. «Lavora con questa» cambia la mandante attiva.':'Puoi selezionare le ditte a cui hai accesso.'}</p>
   </div>{gestore&&<button type="button" className="ap-primary" disabled={busy} onClick={()=>void modifica()}><Plus size={17}/> Nuova mandante</button>}</div>
  {avviso}
  {esito&&<div className="ap-current" role="status">Mandante salvata: <b>{esito.nome}</b> · {esito.codice}.
   {esito.id!==scelta&&<> {corrente?'La selezione resta '+corrente.nome+'.':'Nessuna ditta selezionata.'}
    <button className="ap-secondary" onClick={()=>seleziona(esito.id)}>Lavora con {esito.nome}</button></>}</div>}
  <section className="ap-panel">
   <div className="ap-panel-head">
    <label className="ap-input-group"><Search size={17}/><input aria-label="Cerca mandante" type="search" data-f2="focus" value={termine} onChange={e=>cerca(e.target.value)} placeholder="Nome o codice mandante"/><kbd>F2</kbd></label>
    <span className="ap-muted">{elenco.length} di {ditte.length} ditte</span>
   </div>
   {elenco.map(d=><div key={d.id} className={'ap-ditta-row'+(d.id===scelta?' ap-ditta-scelta':'')}>
    <Building2 size={21}/><div><h2>{d.nome}</h2><small>Codice: {d.codice}{!d.attiva&&' · Sospesa'}</small></div>
    <div className="ap-actions">
     {d.id===scelta?<span className="ap-tag"><Check size={14}/> In uso</span>:<button className="ap-secondary" disabled={busy} onClick={()=>seleziona(d.id)}>Lavora con questa</button>}
     {d.gestisci&&<button className="ap-secondary" disabled={busy} onClick={()=>void modifica(d.id)}>Scheda <ChevronRight size={16}/></button>}
    </div>
   </div>)}
   {!elenco.length&&<p className="ap-empty">{termine?'Nessuna mandante trovata.':'Nessuna mandante abilitata.'}</p>}
  </section>
 </div>
}
