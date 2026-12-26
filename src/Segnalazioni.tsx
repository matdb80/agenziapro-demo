import {useEffect,useRef,useState,type FormEvent} from 'react'
import {CheckCircle2,ImagePlus,MessageSquarePlus,RefreshCw,Trash2} from 'lucide-react'
import {Dialog,DialogContent,DialogDescription,DialogTitle} from './components/ui/dialog'
import {codiceTicket,statiSegnalazione,tipiSegnalazione,type Contesto,type Elenco,type Invio,type Stato,type Ticket,type Tipo} from './lib/segnalazioni'
import {cattura,daFile} from './lib/screenshot'
import './segnalazioni.css'

type Request=<T>(path:string,init?:RequestInit)=>Promise<T>
type Props={request:Request;autore:string;mandante?:{id:string;nome:string};pagina:string}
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
 const [ctx,setCtx]=useState<Contesto>({pagina:props.pagina,mandante_id:null,cliente:'',ordine:''})
 function chiudi(){
  setInizio(null)
  if(location.hash==='#segnalazioni')history.replaceState(null,'',location.pathname+location.search)
 }
 return <>
  <button type="button" className="sg-trigger" data-segnala="" aria-label="Segnalazioni utente" aria-haspopup="dialog"
    title="Invia o consulta le segnalazioni" hidden={!!inizio}
    onPointerDown={e=>e.preventDefault()} onClick={()=>{setCtx(contesto(props));setInizio('nuova')}}>
   <MessageSquarePlus size={23} aria-hidden="true"/>
  </button>
  {inizio&&<Pannello {...props} ctx={ctx} inizio={inizio} chiudi={chiudi}/>}
 </>
}

function Pannello({request,autore,mandante,ctx,inizio,chiudi}:Props&{ctx:Contesto;inizio:Tab;chiudi:()=>void}){
 const [tab,vai]=useState(inizio),[admin,abilita]=useState(false),[busy,attendi]=useState(false)
 const [tipo,setTipo]=useState<Tipo>('errore'),[crit,setCrit]=useState<Invio['criticita']>('normale')
 const [titolo,setTitolo]=useState(''),[descrizione,setDescrizione]=useState(''),[erroreInvio,fallito]=useState('')
 const [immagine,allega]=useState<string|null>(null),[fotoInfo,avvisa]=useState(''),[fotoBusy,carica]=useState(false)
 const [ricevuta,conferma]=useState(''),[id]=useState(()=>crypto.randomUUID())
 const blocco=useRef(false),fotoSeq=useRef(0),partita=useRef(false),manuale=useRef(false)
 useEffect(()=>{
  let live=true
  void request<{gestore:boolean}>(url+'?profilo=1').then(p=>{if(live){abilita(p.gestore);if(!p.gestore&&inizio==='registro')vai('mie')}})
    .catch(()=>{if(live&&inizio==='registro')vai('mie')})
  return()=>{live=false}
 },[request,inizio])
 function foto(promise:Promise<string>,file=false){
  const seq=++fotoSeq.current
  carica(true);avvisa('')
  const timeout=window.setTimeout(()=>{if(seq===fotoSeq.current){fotoSeq.current++;carica(false);avvisa('Acquisizione scaduta. Puoi allegare un’immagine o inviare solo testo.')}},9000)
  void promise.then(v=>{if(seq===fotoSeq.current){allega(v);manuale.current=file}})
   .catch(e=>{if(seq===fotoSeq.current)avvisa(file?errore(e):'Acquisizione non disponibile. Puoi allegare un’immagine o inviare solo testo.')})
   .finally(()=>{window.clearTimeout(timeout);if(seq===fotoSeq.current)carica(false)})
 }
 useEffect(()=>{
  if(tab!=='nuova'||partita.current)return
  const timer=window.setTimeout(()=>{partita.current=true;foto(cattura())},0)
  return()=>window.clearTimeout(timer)
 },[tab])
 function esci(){
  if(blocco.current||busy)return
  if(!ricevuta&&(titolo||descrizione||manuale.current||tipo!=='errore'||crit!=='normale')&&!window.confirm('Chiudere e scartare la segnalazione non inviata?'))return
  fotoSeq.current++;chiudi()
 }
 async function invia(e:FormEvent){
  e.preventDefault()
  if(blocco.current||busy||fotoBusy||ricevuta)return
  blocco.current=true;attendi(true);fallito('')
  try{
   const body:Invio={...ctx,id,tipo,criticita:crit,titolo,descrizione,immagine}
   const r=await request<{numero:string}>(url,params('POST',body))
   conferma(codiceTicket(r.numero));allega(null)
  }catch(e){fallito(errore(e))}finally{blocco.current=false;attendi(false)}
 }
 return <Dialog open onOpenChange={v=>{if(!v)esci()}}>
  <DialogContent segnalazione className={'ap-dialog sg-panel '+(tab==='nuova'?'':'ap-dialog-wide')} onKeyDown={e=>{if(e.key!=='Escape')e.stopPropagation()}}>
   <DialogTitle>Segnalazioni</DialogTitle>
   <DialogDescription>{autore} · {mandante?.nome??'AgenziaPro'}</DialogDescription>
   <nav className="sg-tabs" aria-label="Sezioni segnalazioni">
    {(['nuova','mie','registro'] as const).filter(k=>k!=='registro'||admin).map(k=><button type="button" key={k} disabled={busy}
     aria-pressed={tab===k} onClick={()=>vai(k)}>{k==='nuova'?'Nuova':k==='mie'?'Le mie':'Registro'}</button>)}
   </nav>
   {tab!=='nuova'?<Registro key={tab} request={request} admin={tab==='registro'} busy={busy} attendi={attendi}/>:
    ricevuta?<div className="sg-success" role="status"><CheckCircle2 size={30}/><strong>Segnalazione {ricevuta} registrata</strong>
     <p>Segui gli aggiornamenti in “Le mie”.</p>
     <div className="ap-actions"><button className="ap-secondary" onClick={()=>vai('mie')}>Le mie segnalazioni</button><button className="ap-primary" onClick={esci}>Torna al lavoro</button></div>
    </div>:
    <form onSubmit={invia}>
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
       {immagine&&<a href={immagine} download="schermata" title="Scarica anteprima"><img src={immagine} alt="Anteprima dello screenshot"/></a>}
       <div><strong>Screenshot facoltativo</strong>
        <p role="status">{fotoBusy?'Preparazione immagine…':fotoInfo||(immagine?'Controlla i dati visibili prima di inviare.':'Nessuna immagine allegata.')}</p>
        <div className="sg-links">
         <label className="sg-file"><ImagePlus size={16}/> {immagine?'Sostituisci':'Allega immagine'}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)foto(daFile(f),true);e.target.value=''}}/>
         </label>
         {(immagine||fotoBusy)&&<button type="button" onClick={()=>{fotoSeq.current++;manuale.current=false;carica(false);allega(null);avvisa('')}}>Rimuovi</button>}
        </div>
       </div>
      </div>
      {erroreInvio&&<p role="alert" className="ap-error">{erroreInvio}</p>}
      <div className="ap-actions"><button type="button" className="ap-secondary" onClick={esci}>Annulla</button>
       <button className="ap-primary" disabled={busy||fotoBusy||!titolo.trim()||!descrizione.trim()}>{busy?'Invio…':'Invia segnalazione'}</button></div>
     </fieldset>
    </form>}
  </DialogContent>
 </Dialog>
}

function Registro({request,admin,busy,attendi}:{request:Request;admin:boolean;busy:boolean;attendi:(v:boolean)=>void}){
 const [pagine,setPagine]=useState<string[]>([]),[stato,filtra]=useState(''),[priorita,seleziona]=useState('')
 const [seq,aggiorna]=useState(0),[risposta,mostra]=useState<{key:string;lista?:Elenco;errore?:string}>()
 const [info,esito]=useState(''),[error,fail]=useState('')
 const [pendente,riprova]=useState<{id:string;tickets:string[]}>()
 const base=url+'?ambito='+(admin?'registro':'mie')
 const filtro=base+'&stato='+stato+'&criticita='+priorita
 const path=filtro+'&prima='+(pagine.at(-1)??''),key=path+'#'+seq
 const lista=risposta?.key===key?risposta.lista:undefined
 useEffect(()=>{
  let corrente=true
  void request<Elenco>(path).then(lista=>{if(corrente)mostra({key,lista})}).catch(e=>{if(corrente)mostra({key,errore:errore(e)})})
  return()=>{corrente=false}
 },[request,key,path])
 function reset(){setPagine([]);esito('');fail('');aggiorna(n=>n+1)}
 async function modifica(t:Ticket,azione:Stato|'cancella'){
  if(busy||!admin)return
  if(azione==='cancella'&&!window.confirm('Cancellare '+codiceTicket(t.numero)+'? Scomparirà dal registro, dalle segnalazioni personali e dalle esportazioni.'))return
  attendi(true);fail('');esito('')
  try{
   await request(url,params('PUT',{id:t.id,azione,revisione:t.revisione}))
   esito(codiceTicket(t.numero)+(azione==='cancella'?' cancellata.':' aggiornata.'))
   if(lista?.dati.length===1&&pagine.length)setPagine(p=>p.slice(0,-1))
   aggiorna(n=>n+1)
  }catch(e){fail(errore(e))}finally{attendi(false)}
 }
 async function registra(file:{id:string;tickets:string[]}){
  attendi(true);fail('')
  try{
   for(let i=0;i<file.tickets.length;i+=5000){
    await request(url+'?esportazione=1',params('POST',{id:file.id,tickets:file.tickets.slice(i,i+5000)}))
   }
   riprova(undefined)
   esito('Esportate '+file.tickets.length+' segnalazioni senza screenshot.')
   aggiorna(n=>n+1)
  }catch{
   riprova(file)
   fail('Download avviato. Registrazione del conteggio non confermata.')
  }finally{attendi(false)}
 }
 async function esporta(formato:'json'|'md'){
  if(!admin||busy)return
  attendi(true);fail('');esito('')
  try{
   const righe:Ticket[]=[]
   let prima=''
   for(;;){
    const pagina:Elenco=await request(filtro+'&prima='+prima)
    righe.push(...pagina.dati)
    if(!pagina.altre)break
    prima=pagina.dati.at(-1)!.numero
   }
   if(!righe.length){esito('Nessuna segnalazione da esportare.');return}
   const file={id:crypto.randomUUID(),tickets:righe.map(r=>r.id)}
   const contenuto=formato==='json'?JSON.stringify(righe.map(r=>({...r,ticket:codiceTicket(r.numero)})),null,2):
    righe.map(r=>['## '+codiceTicket(r.numero)+' · '+r.titolo,data(r.creata_il)+' · '+r.autore,
     [tipiSegnalazione[r.tipo],r.criticita,statiSegnalazione[r.stato]].join(' · '),
     [r.mandante,riferimenti(r)].filter(Boolean).join(' · '),r.descrizione].join('\n\n')).join('\n\n')
   const a=document.createElement('a')
   a.href=URL.createObjectURL(new Blob([contenuto],{type:formato==='json'?'application/json':'text/markdown;charset=utf-8'}))
   a.download='AgenziaPro-segnalazioni-'+new Date().toISOString().slice(0,10)+'.'+formato
   a.click();window.setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   await registra(file)
  }catch(e){fail(errore(e))}finally{attendi(false)}
 }
 return <div className="sg-registro">
  <div className="sg-filters">
   <select aria-label="Filtra per stato" disabled={busy} value={stato} onChange={e=>{filtra(e.target.value);reset()}}><option value="">Tutti gli stati</option>{statoOptions}</select>
   <select aria-label="Filtra per criticità" disabled={busy} value={priorita} onChange={e=>{seleziona(e.target.value);reset()}}>
    <option value="">Tutte le priorità</option><option value="normale">Normale</option><option value="bloccante">Bloccante</option>
   </select>
   <button className="ap-secondary" onClick={reset} disabled={busy}><RefreshCw size={15}/> Aggiorna</button>
   {admin&&<><button className="ap-secondary" disabled={busy||!!pendente||!lista?.dati.length} onClick={()=>void esporta('json')}>Esporta JSON</button>
    <button className="ap-secondary" disabled={busy||!!pendente||!lista?.dati.length} onClick={()=>void esporta('md')}>Esporta Markdown</button></>}
  </div>
  {error&&<p role="alert" className="ap-error">{error}</p>}{info&&<p role="status">{info}</p>}
  {pendente&&<button type="button" className="ap-secondary" disabled={busy} onClick={()=>void registra(pendente)}>Riprova il conteggio senza scaricare di nuovo</button>}
  {risposta?.key===key&&risposta.errore?<p className="ap-error" role="alert">{risposta.errore}</p>:!lista?<p role="status">Caricamento…</p>:
   !lista.dati.length?<p>Nessuna segnalazione da mostrare.</p>:lista.dati.map(t=><details className="sg-record" key={t.id}>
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
     {admin&&<div className="sg-filters"><label className="ap-label">Stato<select aria-label="Stato" value={t.stato} disabled={busy} onChange={e=>void modifica(t,e.target.value as Stato)}>{statoOptions}</select></label>
      <button className="ap-danger" disabled={busy} onClick={()=>void modifica(t,'cancella')}><Trash2 size={15}/> Cancella</button></div>}
    </div>
   </details>)}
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
  {error&&<p role="alert">{error}</p>}{foto&&<a href={foto} download="schermata"><img className="sg-large" src={foto} alt="Screenshot della segnalazione"/></a>}</div>
}
