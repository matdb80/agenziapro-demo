import {useUscita} from './lib/uscita'
import Repository,{Mandanti} from './Repository'
import {archivia,daArchiviare,controlla,read,size,type Ditta,type Scelta} from './lib/documenti'
import {FolderOpen} from 'lucide-react'
import {cercaClienti} from './lib/ricerca'
import type { Contatto } from './lib/anagrafiche'
import {useEffect,useRef,useState} from 'react'
import OrderLookup,{type LookupItem} from './components/OrderLookup'
import type {BozzaSalvata} from './lib/bozze'
type Base={mandante:string;request:<T>(path:string,init?:RequestInit)=>Promise<T>}
type Item={id:string;cliente_nome:string;istante:string;operatore:string;mittente:string;destinatario:string;oggetto:string;testo:string;numero:number|null;revisione:number|null;stato:string;allegati:{nome:string;byte:number}[]}
type Page={dati:Item[];altre:boolean;modalita:'simulata'|'reale';mittente:string}
const statusText:Record<string,string>={simulata:'Simulata · nessuna email spedita',accettata:'Accettata dal servizio di posta',errore:'Rifiutata dal servizio',incerto:'Esito incerto · verificare prima di ripetere',in_corso:'In attesa di esito'}
const err=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
export function Registro({mandante,request,cliente}:{cliente?:string}&Base){
 const [page,show]=useState<Page>(),[error,fail]=useState(''),[offset,move]=useState(0),[tick,refresh]=useState(0)
 useEffect(()=>{
  let live=true
  void request<Page>('/api/email?mandante='+mandante+(cliente?'&cliente='+cliente:'')+'&offset='+offset).then(v=>{if(live){show(v);fail('')}}).catch(e=>{if(live)fail(err(e))})
  return()=>{live=false}
 },[mandante,cliente,request,offset,tick])
 const pager=page&&<div className="ap-actions"><button type="button" className="ap-secondary" disabled={!offset} onClick={()=>move(offset-25)}>Precedente</button><button type="button" className="ap-secondary" disabled={!page.altre} onClick={()=>move(offset+25)}>Successiva</button></div>
 return <div className="space-y-3">
 <div className="ap-actions"><strong>Registro invii</strong><button type="button" className="ap-secondary" onClick={()=>{move(0);refresh(tick+1)}}>Aggiorna</button></div>
 {error?<p role="alert">{error}</p>:!page?'Caricamento…':!page.dati.length?'Nessun invio registrato.':<>
 {pager}
 {page.dati.map(r=><details key={r.id} className="ap-mail-entry">
  <summary><span className="ap-muted">{new Date(r.istante).toLocaleString('it-IT',{timeZone:'Europe/Rome'})} · {r.numero?'Ordine B-'+r.numero+' rev. '+r.revisione:'Documentazione'}</span>
   <strong className="block">{r.cliente_nome} · {r.oggetto}</strong><span>{r.destinatario} · {statusText[r.stato]}</span></summary>
  <p>Operatore: {r.operatore} · Mittente: {r.mittente}</p>
  <p className="whitespace-pre-wrap">{r.testo}</p>
  <p>Allegati: {r.allegati.map(f=>f.nome+' ('+size(f.byte)+')').join(', ')}</p>
 </details>)}
 {pager}</>}
 </div>
}
type Rubrica={email:string;email_referenti:Contatto[]}
type Recipient={id:string;name:string;email:string;contatti:Contatto[]}
function destinatario(id:string,name:string,c:Rubrica):Recipient{
 const principale=c.email?[{nome:'Principale',email:c.email}]:[]
 return {id,name,email:c.email,contatti:[...principale,...c.email_referenti]}
}
export type BozzaMail={people:Recipient[];subject:string;body:string;files:File[]}
type ArchivioMail={ditte:Ditta[];archivioBozze:Map<string,BozzaMail>}
export function Compose({campagna,revisionePromo,mandante,request,ordine,nome,lock,onDone,onBusy,extra,ditte=[],archivioBozze}:Base&Partial<ArchivioMail>&{campagna?:string;revisionePromo?:number;extra?:React.ReactNode;ordine?:BozzaSalvata;nome:string;lock:(v:boolean)=>void;onDone?:()=>void;onBusy?:(v:boolean)=>void}){
 const ref=useRef<HTMLInputElement>(null),running=useRef(false),key=useRef(crypto.randomUUID())
 const chiave=campagna?mandante+':'+campagna+':'+revisionePromo:mandante
 const draft=archivioBozze?.get(chiave)
 const [repo,openRepo]=useState(false),[choices,decide]=useState<Scelta[]>([]),[retry,retrySave]=useState(false)
 const [info,notify]=useState(draft?'Bozza ripresa dalla sessione corrente.':'')
 const [people,set]=useState<Recipient[]>(draft?.people??[]),[config,configure]=useState<Page>(),[files,attach]=useState<File[]>(draft?.files??[])
 const [error,fail]=useState(''),[results,report]=useState<string[]>([]),[busy,wait]=useState(false),[review,preview]=useState(false),[done,finish]=useState(false)
 const [subject,title]=useState(draft?.subject??(ordine?'Conferma ordine B-'+ordine.numero+' · '+nome:'Documentazione commerciale · '+nome))
 const [body,write]=useState(draft?.body??'Buongiorno,\n\nin allegato '+(ordine?'la conferma del vostro ordine B-'+ordine.numero+' (rev. '+ordine.revisione+').':'la nostra documentazione commerciale.')+'\n\nCordiali saluti')
 const [changed,dirty]=useState(!!draft)
 useUscita(!ordine&&changed&&!done&&archivioBozze?{nome:'Documentazione promozionale/commerciale',occupato:busy,
  nota:'La bozza e gli allegati restano disponibili per questa mandante finché non aggiorni o chiudi la pagina. Nessuna email sarà inviata.',
  salva:esci=>{archivioBozze.set(chiave,{people,files,subject,body});esci()},scarta:()=>{archivioBozze.delete(chiave)}}:null)
 useEffect(()=>{
  if(!changed||done||ordine)return
  const stop=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
  window.addEventListener('beforeunload',stop);return()=>window.removeEventListener('beforeunload',stop)
 },[changed,done,ordine])
 function addFile(file:File){
  const next=[...files,file];controlla(next)
  if(files.some(f=>file.name===f.name&&f.size===file.size&&f.lastModified===file.lastModified))throw Error('File già allegato.')
  dirty(true);attach(next);fail('')
 }
 const complete=choices.every(c=>c.mandanti===null||!!c.mandanti?.length)
 function select(file:File,mandanti:string[]|null){decide(list=>list.map(x=>x.file===file?{file,mandanti}:x))}
 async function registra(){
  if(!choices.some(s=>s.mandanti?.length))return
  try{notify(await archivia(choices,request,mandante));retrySave(false)}
  catch(e){notify('Repository non aggiornato: '+err(e));retrySave(true)}
 }
 const path='/api/email?mandante='+mandante
 useEffect(()=>{
  let live=true
  void request<Page>(path+(ordine?'&cliente='+ordine.dati.cliente_id:'')).then(v=>{if(live)configure(v)}).catch(e=>{if(live)fail(err(e))})
  if(ordine)void request<Rubrica & {ragione_sociale:string}>('/api/clienti/'+ordine.dati.cliente_id+'?mandante='+mandante).then(c=>{if(live)set([destinatario(ordine.dati.cliente_id,c.ragione_sociale,c)])}).catch(e=>{if(live)fail(err(e))})
  return()=>{live=false}
 },[request,path,ordine,mandante])
 useEffect(()=>{lock(ordine?busy:busy||changed);onBusy?.(busy);return()=>{lock(false);onBusy?.(false)}},[lock,ordine,busy,changed,onBusy])
 async function choose(c:LookupItem){
  if(people.some(p=>p.id===c.id)||people.length>=20)return
  wait(true);fail('')
  try{
   const r=await request<Rubrica>('/api/clienti/'+c.id+'?mandante='+mandante)
   {set(prev=>[...prev,destinatario(c.id,c.name,r)]);dirty(true)}
  }catch(e){fail(err(e))}finally{wait(false)}
 }
 const isReal=config?.modalita==='reale'
 async function check(){
  if(busy||running.current)return
  fail('')
  if(!config||!people.length||people.some(p=>!/^\S+@[^\s@]+\.[^\s@]+$/.test(p.email.trim()))||!subject.trim()||!body.trim()){fail('Seleziona il cliente e completa indirizzo, oggetto e testo.');return}
  if(new Set(people.map(p=>p.email.trim().toLowerCase())).size!==people.length){fail('Indirizzo ripetuto: verifica i destinatari.');return}
  wait(true);running.current=true;notify('')
  try{
   decide(ordine?[]:await daArchiviare(files,request,mandante));preview(true)
  }catch(e){fail(err(e))}finally{wait(false);running.current=false}
 }
 async function send(){
  if(!config||!review||running.current||done||!complete)return
  running.current=true;wait(true);fail('')
  try{
   let success=false
   const allegati=await Promise.all(files.map(read))
   for(const [i,p] of people.entries()){
    try{
     const r=await request<{stato:string}>(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      campagna,revisionePromo,id:i===0?key.current:crypto.randomUUID(),cliente:p.id,destinatario:p.email.trim(),oggetto:subject,testo:body,
      ordine:ordine?{id:ordine.id,revisione:ordine.revisione}:null,allegati,modalita:config.modalita,confermato:true
     })})
     if(r.stato==='simulata'||r.stato==='accettata')success=true
     report(prev=>[...prev,p.name+' · '+statusText[r.stato]])
     if(r.stato==='incerto'){fail('Operazione interrotta. Verifica il registro prima di riprovare.');break}
    }catch(e){fail(p.name+': '+err(e)+' Operazione interrotta. Verifica il registro prima di riprovare.');if(!i&&e instanceof Error&&e.message.startsWith('Allega PDF')){preview(false);return}break}
   }
   if(success)await registra()
   archivioBozze?.delete(chiave);finish(true);dirty(false);onDone?.()
  }catch(e){fail(err(e));preview(false)}finally{wait(false);running.current=false}
 }
 const repoButton=!ordine&&!review&&!done&&<button type="button" className="ap-secondary" disabled={busy} onClick={()=>openRepo(true)}><FolderOpen size={16}/> Repository documenti</button>
 const actions=<div className="ap-actions">{repoButton}{ordine&&<button type="button" className="ap-secondary" onClick={async()=>{const {pdfBozza}=await import('./lib/pdf-bozza');pdfBozza(ordine,nome,true).save('Conferma-B-'+ordine.numero+'-rev-'+ordine.revisione+'.pdf')}}>Anteprima allegato PDF · B-{ordine.numero} rev. {ordine.revisione}</button>}{!done&&<div className="ap-actions">{review?<><button type="button" className="ap-secondary" disabled={busy} onClick={()=>preview(false)}>Modifica</button>
 <button type="button" className="ap-primary" disabled={busy||!complete} onClick={()=>void send()}>{busy?'Operazione in corso…':(isReal?'Conferma invio':'Conferma simulazione')+' · '+people.length+' email'}</button></>:<button type="button" className="ap-primary" disabled={busy||!config} onClick={check}>Controlla prima dell’invio</button>}</div>}{extra}</div>
 return <div data-seg-cliente={ordine?undefined:people.length===1?people[0].name:people.length?people.length+' destinatari':undefined} className="space-y-3">
 <p className={isReal?'ap-warning':'ap-muted'}>{config?isReal?'Invio reale da '+config.mittente:'Simulazione · nessun messaggio uscirà dal collaudo.':'Verifica configurazione…'}</p>
 {actions}
 {repo&&<Repository mandante={mandante} ditte={ditte} request={request} add={addFile} close={()=>openRepo(false)}/>}
 <fieldset disabled={busy||review||done} className="space-y-3" onChange={()=>dirty(true)}>
 {!ordine&&!review&&<OrderLookup inputRef={ref} label="Aggiungi cliente · invio individuale, fino a 20 clienti" placeholder="Codice o parte della ragione sociale" disabled={busy||people.length>=20} select={c=>void choose(c)} search={cercaClienti(request,mandante)}/>}
 {people.map(p=><div key={p.id} className="flex flex-wrap gap-2 items-end">
 <strong className="w-full">{p.name}</strong>
 {!!p.contatti.length&&<label className="ap-label min-w-0 w-full">Destinatario
 <select value={p.contatti.some(c=>c.email===p.email)?p.email:''} onChange={e=>set(people.map(x=>x.id===p.id?{...x,email:e.target.value}:x))}>
 <option value="">Altro indirizzo</option>
 {p.contatti.map(c=><option key={c.email} value={c.email}>{c.nome||'Referente'} · {c.email}</option>)}
 </select></label>}
 <label className="ap-label flex-1">Email per questo invio<input type="email" placeholder="Email per questo invio" value={p.email} maxLength={254} onChange={e=>set(people.map(x=>x.id===p.id?{...x,email:e.target.value}:x))}/></label>
 {!ordine&&!review&&<button type="button" className="ap-secondary" onClick={()=>set(people.filter(x=>x.id!==p.id))}>Rimuovi</button>}</div>)}
 <label className="ap-label">Oggetto<input value={subject} maxLength={200} onChange={e=>title(e.target.value)}/></label>
 <label className="ap-label">Messaggio<textarea value={body} rows={6} maxLength={12000} onChange={e=>write(e.target.value)}/></label>
 {!ordine&&!review&&<label className="ap-label">Allega da disco · PDF, XLS, XLSX · 8 file / 10 MB totali<input type="file" accept=".pdf,.xlsx,.xls" multiple onChange={e=>{const next=[...files,...Array.from(e.target.files??[])];try{controlla(next);attach(next);fail('')}catch(ex){fail(err(ex))}e.target.value=''}}/></label>}
 {files.map((f,i)=><div key={i} className="ap-actions"><span>{f.name} · {size(f.size)}</span>{!review&&<button type="button" className="ap-secondary" onClick={()=>{attach(files.filter((_,k)=>k!==i));dirty(true);fail('')}}>Rimuovi</button>}</div>)}
 </fieldset>
 {review&&!done&&choices.map(({file,mandanti},i)=><fieldset key={i} disabled={busy} className="ap-consent space-y-3">
   <strong>{file.name}</strong>
   <p>Vuoi che questo file sia caricato nel repository interno per futuri invii?</p>
   <div className="ap-actions">
    <button type="button" className="ap-folder" aria-pressed={Array.isArray(mandanti)} onClick={()=>select(file,mandanti??[])}>Sì</button>
    <button type="button" className="ap-folder" aria-pressed={mandanti===null} onClick={()=>select(file,null)}>No</button>
   </div>
   {mandanti&&<Mandanti ditte={ditte} value={mandanti} change={list=>select(file,list)}/>}
   {mandanti&&!mandanti.length&&<p className="ap-warning">Seleziona almeno una mandante.</p>}
 </fieldset>)}
 {review&&!done&&files.length>choices.length&&<p className="ap-muted">Gli allegati già presenti nel repository non verranno duplicati.</p>}
 {review&&!done&&!isReal&&choices.some(c=>c.mandanti?.length)&&<p className="ap-warning">La simulazione salverà davvero i documenti scelti nel repository di collaudo.</p>}
 {info&&<p role="status">{info}</p>}
 {retry&&<button className="ap-secondary" disabled={busy} onClick={async()=>{wait(true);try{await registra()}finally{wait(false)}}}>Riprova solo archiviazione</button>}
 {error&&<p role="alert" className="ap-error">{error}</p>}
 <div role="status">{results.map((r,i)=><p key={i}>{r}</p>)}</div>
 {actions}
 </div>
}

export default function Email({mandante,request,nome,scrivi,bloccaNavigazione,ditte,archivioBozze}:Base&ArchivioMail&{nome:string;scrivi:boolean;bloccaNavigazione:(v:boolean)=>void}){
 const [repo,openRepo]=useState(false)
 const [tick,refresh]=useState(0),[key,reset]=useState(0),[lock,hold]=useState(false),[busy,wait]=useState(false)
 useEffect(()=>{bloccaNavigazione(lock);return()=>bloccaNavigazione(false)},[lock,bloccaNavigazione])
 return <section className="space-y-4">
 <div className="ap-page-heading"><div><h1>Documentazione promozionale/commerciale</h1><p>{nome} · Brochure, listini e cataloghi</p></div></div>
 {scrivi&&<div className="ap-panel ap-work">
 <Compose ditte={ditte} archivioBozze={archivioBozze} key={key} request={request} mandante={mandante} nome={nome} lock={hold} onBusy={wait} extra={<button disabled={busy} className="ap-secondary justify-self-start" onClick={()=>{if(!lock||window.confirm('Scartare il messaggio non salvato?')){archivioBozze.delete(mandante);reset(key+1)}}}>{lock?'Annulla':'Nuova email'}</button>} onDone={()=>refresh(tick+1)}/>
 
 </div>}
 {!scrivi&&<button type="button" className="ap-secondary" onClick={()=>openRepo(true)}>Repository documenti</button>}
 {repo&&<Repository mandante={mandante} ditte={ditte} request={request} close={()=>openRepo(false)}/>}
 <div className="ap-panel ap-work"><Registro key={tick} mandante={mandante} request={request}/></div>
 </section>
}
