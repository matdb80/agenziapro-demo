import {useEffect,useRef,useState,type FormEvent} from 'react'
import {CheckCircle2,ImagePlus,MessageSquarePlus,RefreshCw,Trash2,Pencil,Download,ListChecks} from 'lucide-react'
import BarraSegnalazioni from './components/BarraSegnalazioni'
import {Dialog,DialogContent,DialogDescription} from './components/ui/dialog'
import {codiceTicket,statiSegnalazione,tipiSegnalazione,type Contesto,type Inedite,type Selezione,type Elenco,type Invio,type Stato,type Ticket,type Tipo} from './lib/segnalazioni'
import {cattura,daFile} from './lib/screenshot'
import './segnalazioni.css'

type Request=<T>(path:string,init?:RequestInit)=>Promise<T>
type Props={request:Request;autore:string;mandante?:{id:string;nome:string};pagina:string}
type DaCorreggere=Ticket & {immagine:string|null}
type Tab='nuova'|'mie'|'registro'
const url='/api/segnalazioni'
const params=(method:string,body:unknown)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
const errore=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
const data=(v:string)=>new Date(v).toLocaleString('it-IT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Rome'})
const statoOptions=Object.entries(statiSegnalazione).map(([v,nome])=><option key={v} value={v}>{nome}</option>)
const riferimenti=(v:Contesto)=>[v.pagina,v.cliente&&'Cliente '+v.cliente,v.ordine].filter(Boolean).join(' · ')
function contesto({pagina,mandante}:Props):Contesto{
 const popup=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')).at(-1)
 const titolo=popup?.querySelector('[data-slot="dialog-title"]')?.textContent
 const scheda=popup?.querySelector<HTMLElement>('[data-seg-cliente]')??document.querySelector<HTMLElement>('.ap-content [data-seg-cliente]')
 const ordine=document.querySelector<HTMLElement>('.ap-content [data-seg-ordine]')
 return {pagina:[pagina,titolo].filter(Boolean).join(' · ').slice(0,160),mandante_id:mandante?.id??null,
   cliente:scheda?.dataset.segCliente?.slice(0,120)??'',ordine:ordine?.dataset.segOrdine?.slice(0,160)??''}
}

export default function Segnalazioni(props:Props){
 const [inizio,setInizio]=useState<Tab|null>(()=>location.hash==='#segnalazioni'?'registro':null)
 const [origine,salvaOrigine]=useState(()=>({ctx:contesto(props),mandante:props.mandante}))
 function chiudi(){
  setInizio(null)
  if(location.hash==='#segnalazioni')history.replaceState(null,'',location.pathname+location.search)
 }
 return <>
  <button type="button" className="sg-trigger" data-segnala="" aria-label="Segnalazioni utente" aria-haspopup="dialog"
    data-tooltip="Invia o consulta le segnalazioni" hidden={!!inizio}
    onPointerDown={e=>e.preventDefault()} onClick={()=>{salvaOrigine({ctx:contesto(props),mandante:props.mandante});setInizio('nuova')}}>
   <MessageSquarePlus size={23} aria-hidden="true"/>
  </button>
  {inizio&&<Pannello {...props} {...origine} inizio={inizio} chiudi={chiudi}/>}
 </>
}

function Pannello({request,autore,mandante,ctx,inizio,chiudi}:Props&{ctx:Contesto;inizio:Tab;chiudi:()=>void}){
 const [tab,vai]=useState(inizio),[admin,abilita]=useState(false),[busy,attendi]=useState(false)
 const [ridotta,riduci]=useState(false),[ticket,correggi]=useState<DaCorreggere>()
 const [bozza,sporca]=useState(false),[ricevuta,conferma]=useState(''),[aggiornata,salvata]=useState('')
 const scorrimento=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  let live=true
  void request<{gestore:boolean}>(url+'?profilo=1').then(p=>{if(live){abilita(p.gestore);if(!p.gestore&&inizio==='registro')vai('mie')}})
    .catch(()=>{if(live&&inizio==='registro')vai('mie')})
  return()=>{live=false}
 },[request,inizio])

 useEffect(()=>{scorrimento.current?.scrollTo(0,0)},[tab,ticket,ricevuta])
 function esci(){
  if(busy)return
  if((ticket||bozza)&&!window.confirm(ticket?'Chiudere e scartare le modifiche non salvate?':'Chiudere e scartare la segnalazione non inviata?'))return
  chiudi()
 }
 return <Dialog open modal={false} onOpenChange={v=>{if(!v)esci()}}>
  <DialogContent segnalazione showCloseButton={false}
    className={'ap-dialog sg-panel '+(ridotta?'sg-ridotta':tab==='nuova'||ticket?'':'sg-ampia')}
    onInteractOutside={e=>e.preventDefault()}
    onEscapeKeyDown={e=>{if(!(e.target instanceof Element && e.target.closest('[data-seg-dialog]')))e.preventDefault()}}
    onKeyDown={e=>{if(e.key!=='Escape')e.stopPropagation()}}>
   <BarraSegnalazioni ridotta={ridotta} alterna={()=>riduci(!ridotta)} chiudi={esci} busy={busy}/>
   <div ref={scorrimento} className="sg-contenuto" hidden={ridotta}>
   <DialogDescription>{ticket?[codiceTicket(ticket.numero),ticket.autore,ticket.mandante].filter(Boolean).join(' · '):autore+' · '+(mandante?.nome??'AgenziaPro')}</DialogDescription>
   {!ticket&&<nav className="sg-tabs" aria-label="Sezioni segnalazioni">
    {(['nuova','mie','registro'] as const).filter(k=>k!=='registro'||admin).map(k=><button type="button" key={k} disabled={busy}
     aria-pressed={tab===k} onClick={()=>{vai(k);salvata('')}}>{k==='nuova'?'Nuova':k==='mie'?'Le mie':'Registro'}</button>)}
   </nav>}
   {ticket&&<div className="sg-form">
     <strong>Modifica segnalazione {codiceTicket(ticket.numero)}</strong>
     <Modulo request={request} ctx={ticket} ticket={ticket} attivo busy={busy} attendi={attendi}
      annulla={()=>correggi(undefined)} completa={codice=>{salvata(codice+' aggiornata.');correggi(undefined)}}/>
   </div>}
   {tab!=='nuova'&&<div hidden={!!ticket}>
    {aggiornata&&<p role="status" className="sg-conferma">{aggiornata}</p>}
    <Registro key={tab} request={request} admin={tab==='registro'} busy={busy} attendi={attendi}
      apriModifica={t=>{salvata('');correggi(t)}} aggiornamento={aggiornata}
      rimossa={codice=>{salvata('');if(codice===ricevuta)conferma('')}}/>
   </div>}
   <div hidden={tab!=='nuova'}>
    {ricevuta?<div className="sg-success" role="status"><CheckCircle2 size={30}/><strong>Segnalazione {ricevuta} registrata</strong>
     <p>Segui gli aggiornamenti in “Le mie”.</p>
     <div className="ap-actions"><button className="ap-secondary" onClick={()=>vai('mie')}>Le mie segnalazioni</button><button className="ap-primary" onClick={esci}>Torna al lavoro</button></div>
    </div>:<Modulo request={request} ctx={ctx} attivo={tab==='nuova'} busy={busy} attendi={attendi}
       modificata={()=>sporca(true)} completa={codice=>{sporca(false);conferma(codice)}} annulla={esci}/>}
   </div>
   </div>
  </DialogContent>
 </Dialog>
}

function Modulo({request,ctx,attivo,busy,attendi,ticket,annulla,completa,modificata}:{
 request:Request;ctx:Contesto;attivo:boolean;busy:boolean;attendi:(v:boolean)=>void;ticket?:DaCorreggere
 annulla:()=>void;completa:(codice:string)=>void;modificata?:()=>void
}){
 const [tipo,setTipo]=useState<Tipo>(ticket?.tipo??'errore'),[crit,setCrit]=useState<Invio['criticita']>(ticket?.criticita??'normale')
 const [titolo,setTitolo]=useState(ticket?.titolo??''),[descrizione,setDescrizione]=useState(ticket?.descrizione??''),[erroreInvio,fallito]=useState('')
 const [immagine,allega]=useState<string|null>(ticket?.immagine??null),[fotoInfo,avvisa]=useState(''),[fotoBusy,carica]=useState(false)
 const [id]=useState(()=>ticket?.id??crypto.randomUUID())
 const blocco=useRef(false),fotoSeq=useRef(0),partita=useRef(false)
 function foto(promise:Promise<string>,file=false){
  const seq=++fotoSeq.current
  carica(true);avvisa('')
  const timeout=window.setTimeout(()=>{if(seq===fotoSeq.current){fotoSeq.current++;carica(false);avvisa('Acquisizione scaduta. Puoi allegare un’immagine o inviare solo testo.')}},9000)
  void promise.then(v=>{if(seq===fotoSeq.current){allega(v)}})
   .catch(e=>{if(seq===fotoSeq.current)avvisa(file?errore(e):'Acquisizione non disponibile. Puoi allegare un’immagine o inviare solo testo.')})
   .finally(()=>{window.clearTimeout(timeout);if(seq===fotoSeq.current)carica(false)})
 }
 useEffect(()=>{
  if(ticket||!attivo||partita.current)return
  const timer=window.setTimeout(()=>{partita.current=true;foto(cattura())},0)
  return()=>window.clearTimeout(timer)
 },[attivo,ticket])

 async function invia(e:FormEvent){
  e.preventDefault()
  if(blocco.current||busy||fotoBusy||!attivo)return
  blocco.current=true;attendi(true);fallito('')
  try{
   const campi={id,tipo,criticita:crit,titolo,descrizione,immagine}
   if(ticket){
    await request(url,params('PUT',{...campi,azione:'correggi',revisione:ticket.revisione}))
    completa(codiceTicket(ticket.numero))
   }else{
    const body:Invio={...ctx,...campi}
    const r=await request<{numero:string}>(url,params('POST',body))
    completa(codiceTicket(r.numero))
   }
  }catch(e){fallito(errore(e))}finally{blocco.current=false;attendi(false)}
 }
 return <form onSubmit={invia} onChange={modificata}>
     <fieldset disabled={busy} className="sg-form">
      <p className="sg-context">{riferimenti(ctx)}</p>
      <div className="sg-pair">
       <label className="ap-label">Tipo<select value={tipo} onChange={e=>setTipo(e.target.value as Tipo)}>{Object.entries(tipiSegnalazione).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
       <label className="ap-label">Criticità<select value={crit} onChange={e=>setCrit(e.target.value as Invio['criticita'])}><option value="normale">Normale</option><option value="bloccante">Bloccante</option></select></label>
      </div>
      {crit==='bloccante'&&<small className="sg-warning">Se non puoi proseguire il lavoro, scegli questa priorità. L’amministratore riceverà un avviso via email.</small>}
      <label className="ap-label">Titolo<input required maxLength={150} value={titolo} placeholder="Riassumi la segnalazione" onChange={e=>setTitolo(e.target.value)}/></label>
      <label className="ap-label">Descrizione<textarea required maxLength={5000} rows={4} value={descrizione} placeholder="Che cosa è successo? Che cosa ti aspettavi?" onChange={e=>setDescrizione(e.target.value)}/></label>
      <div className="sg-shot">
       {immagine&&<a href={immagine} download="schermata" data-tooltip="Scarica anteprima"><img src={immagine} alt="Anteprima dello screenshot"/></a>}
       <div><strong>Screenshot facoltativo</strong>
        <p role="status">{fotoBusy?'Preparazione immagine…':fotoInfo||(immagine?'Controlla i dati visibili prima di inviare.':'Nessuna immagine allegata.')}</p>
        <div className="sg-links">
         <label className="sg-file"><ImagePlus size={16}/> {immagine?'Sostituisci':'Allega immagine'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)foto(daFile(f),true);e.target.value=''}}/>
         </label>
         {(immagine||fotoBusy)&&<button type="button" onClick={()=>{fotoSeq.current++;modificata?.();carica(false);allega(null);avvisa('')}}>Rimuovi</button>}
        </div>
       </div>
      </div>
      {erroreInvio&&<p role="alert" className="ap-error">{erroreInvio}</p>}
      <div className="ap-actions"><button type="button" className="ap-secondary" onClick={annulla}>{ticket?'Annulla':'Scarta'}</button>
       <button className="ap-primary" disabled={busy||fotoBusy||!titolo.trim()||!descrizione.trim()}>{ticket?(busy?'Salvataggio…':'Salva modifiche'):(busy?'Invio…':'Invia segnalazione')}</button></div>
     </fieldset>
    </form>
}

function Registro({request,admin,busy,attendi,apriModifica,aggiornamento,rimossa}:{
 request:Request;admin:boolean;busy:boolean;attendi:(v:boolean)=>void;apriModifica:(t:DaCorreggere)=>void;aggiornamento:string;rimossa:(codice:string)=>void
}){
 const [pagine,setPagine]=useState<string[]>([]),[stato,filtra]=useState(''),[priorita,seleziona]=useState('')
 const [seq,aggiorna]=useState(0),[risposta,mostra]=useState<{key:string;lista?:Elenco;errore?:string}>()
 const [info,esito]=useState(''),[error,fail]=useState('')
 const [tutte,selezionaTutte]=useState<Inedite>()
 const [scelte,cambia]=useState<string[]>([])
 const [ultimo,memorizza]=useState<{nome:string;blob:Blob}>()
 const totale=tutte?Math.max(0,tutte.totale-scelte.length):scelte.length
 const conSelezione=!!tutte||scelte.length>0
 function azzera(){selezionaTutte(undefined);cambia([])}
 function selezionata(t:Ticket){return !t.esportazioni&&(tutte?BigInt(t.numero)<=BigInt(tutte.fino)&&!scelte.includes(t.id):scelte.includes(t.id))}
 function selezionaRiga(t:Ticket){
  cambia(old=>old.includes(t.id)?old.filter(x=>x!==t.id):[...old,t.id])
 }
 const base=url+'?ambito='+(admin?'registro':'mie')
 const filtro=base+'&stato='+stato+'&criticita='+priorita
 const path=filtro+'&prima='+(pagine.at(-1)??''),key=path+'#'+seq+'#'+aggiornamento
 const lista=risposta?.key===key?risposta.lista:undefined
 useEffect(()=>{
  let corrente=true
  void request<Elenco>(path).then(lista=>{if(corrente)mostra({key,lista})}).catch(e=>{if(corrente)mostra({key,errore:errore(e)})})
  return()=>{corrente=false}
 },[request,key,path])
 function reset(){azzera();setPagine([]);esito('');fail('');aggiorna(n=>n+1)}
 async function modifica(t:Ticket,azione:Stato|'cancella'|'ritira'){
  if(busy||(azione==='ritira'?admin||!t.modificabile:!admin))return
  const elimina=azione==='ritira'||azione==='cancella'
  if(azione==='ritira'&&!window.confirm('Eliminare '+codiceTicket(t.numero)+' «'+t.titolo+'»? La segnalazione sparirà da Le mie e dal Registro. Sarà esclusa da invii ed esportazioni. Testo e screenshot resteranno archiviati.'))return
  if(azione==='cancella'&&!window.confirm('Cancellare '+codiceTicket(t.numero)+'? Scomparirà dal registro, dalle segnalazioni personali e dalle esportazioni.'))return
  attendi(true);fail('');esito('')
  try{
   await request(url,params('PUT',{id:t.id,azione,revisione:t.revisione}))
   if(elimina){azzera();rimossa(codiceTicket(t.numero))}
   esito(codiceTicket(t.numero)+(elimina?' eliminata.':' aggiornata.'))
   if(lista?.dati.length===1&&pagine.length)setPagine(p=>p.slice(0,-1))
   aggiorna(n=>n+1)
  }catch(e){fail(errore(e));if(elimina)aggiorna(n=>n+1)}finally{attendi(false)}
 }
 async function modificaDati(t:Ticket){
  if(busy||!t.modificabile)return
  attendi(true);fail('');esito('')
  try{
   const immagine=t.allegata?(await request<{immagine:string}>(base+'&id='+t.id)).immagine:null
   apriModifica({...t,immagine})
  }catch(e){fail(errore(e))}finally{attendi(false)}
 }
 async function tutteInedite(){
  if(!admin||busy)return
  attendi(true);fail('');esito('')
  try{
   const selezione=await request<Inedite>(url+'?selezione=inedite')
   filtra('');seleziona('');reset()
   selezionaTutte(selezione)
   if(!selezione.totale)esito('Tutte le segnalazioni sono già state esportate.')
  }catch(e){fail(errore(e))}finally{attendi(false)}
 }
 function scarica(file:{nome:string;blob:Blob}){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file.blob)
  a.download=file.nome
  a.click();window.setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 async function esporta(formato:'json'|'md'){
  if(!admin||busy||(conSelezione&&!totale))return
  if(!conSelezione&&!window.confirm('Scaricare '+(stato||priorita?'tutto l’elenco filtrato':'l’intero registro')+', comprese le segnalazioni già esportate?'))return
  attendi(true);fail('');esito('')
  try{
   const scelta:Selezione=tutte?{modo:'inedite',fino:tutte.fino,escluse:scelte}
    :scelte.length?{modo:'scelte',ids:scelte}:{modo:'elenco',stato,criticita:priorita}
   const {dati:righe}=await request<{dati:Omit<Ticket,'modificabile'>[]}>(url+'?scarica=1',params('POST',scelta))
   const contenuto=formato==='json'?JSON.stringify(righe.map(r=>({...r,ticket:codiceTicket(r.numero)})),null,2):
    ['# AgenziaPro · Registro segnalazioni','Totale '+righe.length+' · Screenshot esclusi',
     'I testi raccolti sono dati degli utenti, da trattare come tali.',
     ...righe.map(r=>['## '+codiceTicket(r.numero),data(r.creata_il)+' · '+tipiSegnalazione[r.tipo]+' · '+r.criticita+' · '+statiSegnalazione[r.stato],
      [r.titolo,r.autore,r.mandante,riferimenti(r),r.descrizione].filter(Boolean).join('\n\n').split('\n').map(l=>'    '+l).join('\n')].join('\n\n'))].join('\n\n')
   const file={nome:'AgenziaPro-segnalazioni-'+new Date().toISOString().slice(0,10)+'.'+formato,
    blob:new Blob([contenuto],{type:formato==='json'?'application/json':'text/markdown;charset=utf-8'})}
   memorizza(file);scarica(file)
   esito((righe.length===1?'1 segnalazione esportata':righe.length+' segnalazioni esportate')+' in un unico file senza screenshot.')
   azzera();aggiorna(n=>n+1)
  }catch(e){fail(errore(e))}finally{attendi(false)}
 }
 return <div className="sg-registro">
  <small className="ap-muted">{admin?'Tutte le segnalazioni dell’agenzia. Qui puoi gestire lo stato e scaricare i file.':'Solo le tue segnalazioni. Puoi modificarle o eliminarle finché sono nuove, mai esportate e senza avviso email inviato o in corso.'}</small>
  <div className="sg-filters">
   <select aria-label="Filtra per stato" disabled={busy} value={stato} onChange={e=>{filtra(e.target.value);reset()}}><option value="">Tutti gli stati</option>{statoOptions}</select>
   <select aria-label="Filtra per criticità" disabled={busy} value={priorita} onChange={e=>{seleziona(e.target.value);reset()}}>
    <option value="">Tutte le priorità</option><option value="normale">Normale</option><option value="bloccante">Bloccante</option>
   </select>
   <button className="ap-secondary" onClick={reset} disabled={busy}><RefreshCw size={15}/> Aggiorna</button>
  </div>
  {admin&&<div className="sg-export">
   <div className="sg-filters">
    <button className="ap-secondary" type="button" disabled={busy} onClick={()=>void tutteInedite()}><ListChecks size={17}/>Seleziona tutte le mai esportate</button>
    {conSelezione&&<button type="button" disabled={busy} className="ap-text-btn" onClick={azzera}>Azzera selezione</button>}
   </div>
   <div className="sg-export-actions">
    <div><strong role="status">{conSelezione?totale===1?'1 selezionata':totale+' selezionate':stato||priorita?'Elenco filtrato':'Intero registro'}</strong>
    <small>{tutte?'Tutte le pagine del registro, senza filtri.':conSelezione?'Selezione manuale su più pagine.':'La selezione automatica comprende tutte le pagine e azzera i filtri.'} Screenshot esclusi.</small></div>
    <div className="sg-filters">
     <button className="ap-primary" type="button" disabled={busy||(conSelezione?!totale:!lista?.dati.length)} onClick={()=>void esporta('md')}><Download size={16}/>{conSelezione?'Scarica per ChatGPT (.md)':'Scarica elenco (.md)'}</button>
     <button className="ap-secondary" type="button" disabled={busy||(conSelezione?!totale:!lista?.dati.length)} onClick={()=>void esporta('json')}>Esporta JSON</button>
    </div>
   </div>
  </div>}
  {error&&<p role="alert" className="ap-error">{error}</p>}{info&&<p role="status">{info}</p>}
  {ultimo&&<button type="button" className="ap-text-btn" disabled={busy} onClick={()=>scarica(ultimo)}>Scarica di nuovo l’ultimo file ({ultimo.nome})</button>}
  {risposta?.key===key&&risposta.errore?<p className="ap-error" role="alert">{risposta.errore}</p>:!lista?<p role="status">Caricamento…</p>:
   !lista.dati.length?<p>Nessuna segnalazione da mostrare.</p>:lista.dati.map(t=><div key={t.id} className="sg-riga">
    {admin&&<input type="checkbox" aria-label={'Seleziona '+codiceTicket(t.numero)}
      title={t.esportazioni?'Già esportata':'Includi nel file'} checked={selezionata(t)}
      disabled={busy||!!t.esportazioni||!!(tutte&&BigInt(t.numero)>BigInt(tutte.fino))} onChange={()=>selezionaRiga(t)}/>}
    <details className="sg-record">
    <summary><span className="sg-code">{codiceTicket(t.numero)}</span>
     <span className="sg-title"><strong>{t.titolo}</strong><small>{data(t.creata_il)} · {admin?t.autore+' · ':''}{tipiSegnalazione[t.tipo]}</small></span>
     {t.criticita==='bloccante'&&<b className="sg-urgent">Bloccante</b>}
     {admin&&<span className="ap-tag">{t.esportazioni?'Esportata ('+t.esportazioni+')':'Mai esportata'}</span>}
     <span className="sg-state">{statiSegnalazione[t.stato]}</span>
    </summary>
    <div className="sg-body">
     <p className="sg-context">{[t.mandante,riferimenti(t)].filter(Boolean).join(' · ')}</p>
     <p className="sg-description">{t.descrizione}</p>
     <small>Aggiornata il {data(t.aggiornata_il)}{admin&&t.criticita==='bloccante'?(t.avvisata?' · Email inviata':' · Avviso in attesa'):''}</small>
     {t.allegata&&<Allegato request={request} path={base+'&id='+t.id}/>}
     {t.modificabile&&<div className="sg-filters">
      <button type="button" className="ap-secondary sg-modifica" disabled={busy} onClick={()=>void modificaDati(t)}><Pencil size={15}/> Modifica segnalazione</button>
      {!admin&&<button type="button" className="ap-danger" disabled={busy} onClick={()=>void modifica(t,'ritira')}><Trash2 size={15}/> Elimina segnalazione</button>}
     </div>}
     {admin&&<div className="sg-filters"><label className="ap-label">Stato<select aria-label="Stato" value={t.stato} disabled={busy} onChange={e=>void modifica(t,e.target.value as Stato)}>{statoOptions}</select></label>
      <button className="ap-danger" disabled={busy} onClick={()=>void modifica(t,'cancella')}><Trash2 size={15}/> Cancella</button></div>}
    </div>
   </details></div>)}
  {(pagine.length>0||lista?.altre)&&<div className="ap-actions"><button disabled={busy||!pagine.length} className="ap-secondary" onClick={()=>setPagine(p=>p.slice(0,-1))}>Precedente</button>
   <span>Pagina {pagine.length+1}</span><button disabled={busy||!lista?.altre} className="ap-secondary" onClick={()=>setPagine(p=>[...p,lista!.dati.at(-1)!.numero])}>Successiva</button></div>}
 </div>
}

function Allegato({request,path}:{request:Request;path:string}){
 const [foto,mostra]=useState(''),[error,fail]=useState(''),[busy,attendi]=useState(false)
 async function apri(){
  if(foto){mostra('');return}
  attendi(true);fail('')
  try{const r=await request<{immagine:string}>(path);mostra(r.immagine)}catch(e){fail(errore(e))}finally{attendi(false)}
 }
 return <div><button className="ap-secondary" disabled={busy} onClick={()=>void apri()}>{foto?'Nascondi screenshot':'Mostra screenshot'}</button>
  {error&&<p role="alert">{error}</p>}{foto&&<a href={foto} download="schermata" data-tooltip="Scarica lo screenshot"><img className="sg-large" src={foto} alt="Screenshot della segnalazione"/></a>}</div>
}
