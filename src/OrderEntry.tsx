import {AllegaOriginali,StoricoOriginali} from './components/OriginaliOrdine'
import {read} from './lib/documenti'
import {Promemoria} from './Promemoria'
import CercaRiga from './components/CercaRiga'
import CondizioniCliente from './components/CondizioniCliente'
import {ArticleCard,FamilyCode} from './components/ArticleCard'
import {useUscita} from './lib/uscita'
import {cercaClienti} from './lib/ricerca'
import {Compose} from './Email'
import {useEffect,useEffectEvent,useRef,useState,type KeyboardEvent} from 'react'
import {ArrowLeft,Plus,ArrowUpNarrowWide,RefreshCw,FileText,CheckCircle2,Search,Keyboard,AlertTriangle,Trash2,History,ChevronRight,Download,SlidersHorizontal} from 'lucide-react'
import {MAX_RIGHE_BOZZA,nuovaBozza,schemaBozza,type DatiBozza,type CalcoloBozza,type BozzaSalvata,type RigaBozza} from './lib/bozze'
import {fingerprint,sortRows,insertAt,money,dateIt,priceSource} from './lib/order-entry'
import ArticleLookup from './components/ArticleLookup'
import OrderLookup,{type LookupItem} from './components/OrderLookup'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import type {Cliente as SchedaCliente} from './lib/anagrafiche'
import {ArticleHistory,ArticlePrices,CustomerActivity,CustomerArticleSales} from './components/CommercialLookup'
export type Origine={righeOriginali?:string[];riordino?:boolean;id:string;numero:string;imponibile:string;client:LookupItem;names:Record<string,LookupItem>;dati:DatiBozza;snapshot?:BozzaSalvata}
type Props={iniziale?:string;origine?:Origine;torna?:()=>void;mandante:string;nomeMandante:string;scrivi:boolean;manuale:boolean;request:<T>(path:string,init?:RequestInit)=>Promise<T>;bloccaNavigazione:(locked:boolean)=>void;nuovo?:boolean}
type Elenco={data_consegna?:string|null;n_originali:number;inviata:number|null;id:string;numero:number;revisione:number;cliente_nome:string;riferimento:string;data_ordine:string;imponibile:number|string}
type Editor={ordine_originale?:string|null;id:string;numero?:number;rev:number;dati:DatiBozza}
const sortOptions=[
 {key:'1',by:'famiglia',label:'Famiglia',hint:'Le righe senza famiglia restano in fondo.'},
 {key:'2',by:'codice',label:'Codice',hint:'Codice articolo'},
 {key:'3',by:'quantita',label:'Quantità',hint:'Quantità in ordine'},
] as const
type SortOption=typeof sortOptions[number]
type Modal='sort'|'email'|'review'|'conditions'|'help'|'sales'|'history'|'customer'|'article'|'find'|'remove'|'discard'|'listini'|'activity'
const campi=[['tipo_ordine','Tipo ordine',80],['consegna','Indicazioni di consegna · anche sul PDF cliente',160],['destinatario','Destinatario diverso',250],['indirizzo_destinazione','Indirizzo destinazione diversa',300],['note','Note ordine',2000]] as const
const post=(body:unknown):RequestInit=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
const errmsg=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
const newEditor=():Editor=>({id:crypto.randomUUID(),rev:0,dati:nuovaBozza()})
function useVenditeUniche(request:Props['request'],mandante:string,cliente?:string,ordine?:string){
 const path=ordine&&cliente?'/api/vendite-uniche?'+new URLSearchParams({mandante,cliente,ordine}):''
 const [risultato,setRisultato]=useState<{path:string;articoli:Set<string>}>()
 useEffect(()=>{
   if(!path)return
   let live=true
   void request<{articoli:string[]}>(path).then(({articoli})=>{
     if(live)setRisultato({path,articoli:new Set(articoli)})
   }).catch(()=>{
     // In caso di errore lascia accessibile lo storico senza presumere l'unicità.
     if(live)setRisultato({path,articoli:new Set()})
   })
   return()=>{live=false}
 },[path,request])
 const articoli=risultato?.path===path?risultato.articoli:undefined
 return {articoli,inAttesa:!!path&&!articoli}
}
const shortcuts=[['F2','Ricerca cliente o articolo'],['Shift+F2','Ordinamento righe · 1 Famiglia, 2 Codice, 3 Quantità'],['F3','Ricerca cliente / listini articolo'],['F4','Nuova bozza / scheda articolo'],['F5','Note cliente'],['Shift+F5','Storico cliente e fatture'],['F6','Condizioni attive del cliente'],['F7','Inserisci riga'],['F8','Rimuovi riga selezionata'],['F9','Guida tastiera'],['F10','Controlla la bozza e scegli se allegare l’originale'],['Shift+F4','Scheda cliente'],['Shift+F7','Storico e confronto articolo'],['F11','Cerca nelle righe'],['Shift+F11','PDF bozza salvata'],['Esc','Chiudi / annulla'],['Ctrl+Home / End','Prima riga / nuovo articolo'],['Invio / Tab','Avanza / conferma valore']]
export default function OrderEntry({iniziale,mandante,nomeMandante,scrivi,manuale,request,bloccaNavigazione,origine,torna,nuovo=false}:Props){
 const [lista,setLista]=useState<Elenco[]>([]),[offset,setOffset]=useState(0),[altre,setAltre]=useState(false),[loaded,setLoaded]=useState(false),[listFilter,setListFilter]=useState('')
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[msg,setMsg]=useState('')
 const [editor,setEditor]=useState<Editor|null>(()=>origine?{id:origine.id,numero:origine.snapshot?.numero,rev:origine.snapshot?.revisione??0,dati:origine.dati}:nuovo&&scrivi?newEditor():null)
 const [snapshot,setSnapshot]=useState<BozzaSalvata|null>(origine?.snapshot??null),[preview,setPreview]=useState<{key:string;value:CalcoloBozza}|null>(origine?.snapshot?{key:fingerprint(origine.dati),value:origine.snapshot.calcolo}:null)
 const [priceError,setPriceError]=useState(''),[client,setClient]=useState<LookupItem|null>(origine?.client??null),[names,setNames]=useState<Record<string,LookupItem>>(origine?.names??{})
 const [active,setActive]=useState(0),[insert,setInsert]=useState<number|null>(null),[extra,setExtra]=useState(false)
 const [verso,impostaVerso]=useState<'asc'|'desc'>('asc')
 const [sending,setSending]=useState(false)
 const [modal,setModal]=useState<Modal|null>(null),[detail,setDetail]=useState<SchedaCliente|null>(null),[modalError,setModalError]=useState(''),[modalBusy,setModalBusy]=useState(false)
 const destinazione=useRef<number|null>(null)
 const [trovata,evidenzia]=useState<RigaBozza|null>(null)
 const dataConsegna=useRef<HTMLInputElement>(null)
 const customerRef=useRef<HTMLInputElement>(null),articleRef=useRef<HTMLInputElement>(null),refRef=useRef<HTMLInputElement>(null),workRef=useRef<HTMLElement>(null)
 const qtyRefs=useRef<(HTMLInputElement|null)[]>([]),focusReturn=useRef<HTMLElement|null>(null),loadSeq=useRef(0),actionLock=useRef(false),calcSeq=useRef(0),modalSeq=useRef(0)
 const q='?mandante='+encodeURIComponent(mandante),d=editor?.dati,key=d?fingerprint(d):''
 const calc=preview?.key===key?preview.value:null
 const saved=!!snapshot&&snapshot.id===editor?.id&&fingerprint(snapshot.dati)===key
 const originale=origine&&!origine.riordino&&!snapshot&&d===origine.dati?origine:undefined
 const fonte=saved&&snapshot?{tipo:'bozza' as const,id:snapshot.id,revisione:snapshot.revisione}:undefined
 const dirty=!!editor&&!saved,selectedRow=d?.righe[active]
 const ordineArchivio=origine&&!origine.riordino?origine.id:editor?.ordine_originale!=null?editor.id:undefined
 const uniche=useVenditeUniche(request,mandante,d?.cliente_id,ordineArchivio)
 useEffect(()=>{bloccaNavigazione(busy||!!editor);return ()=>bloccaNavigazione(false)},[busy,editor,bloccaNavigazione])
 useEffect(()=>{if(!dirty||!scrivi)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty,scrivi])
 useEffect(()=>{
   let live=true
   const seq=++loadSeq.current
   const timer=window.setTimeout(()=>{
     void request<{dati:Elenco[];altre:boolean}>('/api/bozze'+q+'&q='+encodeURIComponent(listFilter)).then(r=>{
       if(live&&seq===loadSeq.current){setLista(r.dati);setOffset(0);setAltre(r.altre);setLoaded(true)}
     }).catch(e=>{if(live&&seq===loadSeq.current)setError(errmsg(e))})
   },listFilter?250:0)
   return()=>{window.clearTimeout(timer);live=false}
 },[q,request,listFilter])
 useEffect(()=>{if(editor?.rev===0&&!editor.dati.cliente_id)customerRef.current?.focus()},[editor?.id,editor?.rev,editor?.dati.cliente_id])
 const editorId=editor?.id
 useEffect(()=>{
   if(!editorId||document.activeElement===document.body)workRef.current?.focus({preventScroll:true})
 },[editorId])
 useEffect(()=>{
   const seq=++calcSeq.current
   if(!d||!scrivi||saved||!schemaBozza.safeParse(d).success)return
   let mounted=true
   const timer=window.setTimeout(()=>{setPriceError('');void request<CalcoloBozza>('/api/bozze/calcola'+q,post(d)).then(value=>{if(mounted&&seq===calcSeq.current)setPreview({key,value})}).catch(e=>{if(mounted&&seq===calcSeq.current)setPriceError(errmsg(e))})},350)
   return()=>{window.clearTimeout(timer);mounted=false}
 },[d,key,q,request,saved,scrivi])
 async function elenco(next=0){const seq=++loadSeq.current;setBusy(true);setError('');try{const r=await request<{dati:Elenco[];altre:boolean}>('/api/bozze'+q+'&q='+encodeURIComponent(listFilter)+'&offset='+next);if(seq===loadSeq.current){setLista(r.dati);setAltre(r.altre);setOffset(next);setLoaded(true)}}catch(e){setError(errmsg(e))}finally{setBusy(false)}}
 function reset(){destinazione.current=null;evidenzia(null);calcSeq.current++;setPreview(null);setSnapshot(null);setClient(null);setNames({});setActive(0);setInsert(null);setExtra(false);setError('');setMsg('');setPriceError('')}
 function start(){if(!scrivi||busy)return;reset();setEditor(newEditor())}
 function cambia(data:DatiBozza){if(!editor||busy||!scrivi)return;calcSeq.current++;setEditor({...editor,dati:data});setPreview(null);setError('');setPriceError('');setMsg('')}
 function riga(i:number,row:RigaBozza){if(d)cambia({...d,righe:d.righe.map((r,j)=>i===j?row:r)})}
 async function apri(id:string){if(actionLock.current)return;actionLock.current=true;setBusy(true);reset();try{const r=await request<BozzaSalvata>('/api/bozze/'+encodeURIComponent(id)+q);setEditor({ordine_originale:r.ordine_originale??editor?.ordine_originale,id:r.id,numero:r.numero,rev:r.revisione,dati:r.dati});setSnapshot(r);setPreview({key:fingerprint(r.dati),value:r.calcolo});setClient({id:r.dati.cliente_id,code:r.calcolo.cliente.codice,name:r.calcolo.cliente.nome});setNames(Object.fromEntries(r.calcolo.righe.map(a=>[a.articolo_id,{id:a.articolo_id,code:a.codice,name:a.descrizione,...r.famiglie?.[a.articolo_id]}])))}catch(e){setError(errmsg(e))}finally{setBusy(false);actionLock.current=false}}
 const apriIniziale=useEffectEvent((id:string)=>void apri(id))
 useEffect(()=>{
   if(!iniziale)return
   const timer=window.setTimeout(()=>apriIniziale(iniziale),0)
   return()=>window.clearTimeout(timer)
 },[iniziale])
 function focusArticle(){requestAnimationFrame(()=>articleRef.current?.focus())}
 function focusQty(i:number){requestAnimationFrame(()=>{qtyRefs.current[i]?.focus();qtyRefs.current[i]?.select()})}
 function addArticle(a:LookupItem){if(!d||d.righe.length>=MAX_RIGHE_BOZZA)return;const result=insertAt(d.righe,{articolo_id:a.id,quantita:'1',sconto_manuale:null},insert);setNames(n=>({...n,[a.id]:a}));cambia({...d,righe:result.rows});setInsert(null);setActive(result.index);focusQty(result.index)}
 function openModal(m:Modal){destinazione.current=null;focusReturn.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setModalError('');setModal(m)}
 function restoreFocus(){requestAnimationFrame(()=>{const target=focusReturn.current;if(target?.isConnected&&target!==document.body&&!target.matches(':disabled'))target.focus();else workRef.current?.focus()})}
 function vaiAllaRiga(i:number){
   if(!d?.righe[i])return
   setActive(i);evidenzia(d.righe[i]);destinazione.current=i
   closeModal()
 }
 // Il dialogo conserva il focus durante l'animazione di uscita.
 // Attendi il rilascio del focus prima di centrare la singola occorrenza.
 function dopoChiusura(){
   const i=destinazione.current
   if(i===null){restoreFocus();return}
   destinazione.current=null
   requestAnimationFrame(()=>{
     const qty=qtyRefs.current[i],row=qty?.closest('tr')
     const target=qty?.disabled?row?.querySelector<HTMLElement>('.ap-line-name'):qty
     if(!target?.isConnected){restoreFocus();return}
     target.focus({preventScroll:true})
     if(target instanceof HTMLInputElement)target.select()
     target.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'})
   })
 }
 function closeModal(){afterSave.current=undefined;modalSeq.current++;setModal(null);setModalBusy(false);if(destinazione.current===null)restoreFocus()}
 function closeEditor(){setModal(null);setEditor(null);reset();torna?.()}
 function cancel(){if(busy)return;if(dirty&&scrivi)openModal('discard');else closeEditor()}
 const moduloOriginali=useRef<HTMLFormElement>(null)
 const afterSave=useRef<(()=>void)|undefined>(undefined)
 useUscita(editor&&scrivi?{nome:origine?.riordino?'Riordino da '+origine.numero:origine?'Ordine '+origine.numero:editor.numero?'Bozza B-'+editor.numero:'Nuovo ordine',occupato:busy||sending,
  nota:'Il salvataggio prevede il controllo della bozza. Nessun ordine sarà inoltrato.',salva:esci=>{if(saved)esci();else void review(esci)}}:null)
 async function review(esci?:()=>void){
   if(!editor||!scrivi||actionLock.current)return
   if(dataConsegna.current&&!dataConsegna.current.validity.valid){
     setError('Completa la data indicativa di consegna oppure lascia vuoto il campo.')
     dataConsegna.current.focus()
     return
   }
   const v=schemaBozza.safeParse(editor.dati);if(!v.success){setError('Seleziona cliente e almeno una riga con quantità valida. Controlla data, listino e sconti.');if(!editor.dati.cliente_id)customerRef.current?.focus();else if(!editor.dati.righe.length)focusArticle();return}
   actionLock.current=true;calcSeq.current++;setBusy(true);setError('');setPriceError('');setPreview(null)
   try{const value=await request<CalcoloBozza>('/api/bozze/calcola'+q,post(v.data));setPreview({key,value});afterSave.current=esci;openModal('review')}catch(e){setError(errmsg(e))}finally{setBusy(false);actionLock.current=false}
 }
 async function salva(files:File[]){
   if(!editor||!calc||!scrivi||actionLock.current)return
   const v=schemaBozza.safeParse(editor.dati);if(!v.success)return
   actionLock.current=true;setBusy(true);setModalError('')
   try{
     const originali=await Promise.all(files.map(read))
     const r=await request<BozzaSalvata>('/api/bozze'+q,post({
       id:editor.id,revisione:editor.rev,dati:v.data,versione_calcolo:calc.versione_calcolo,originali,
     }))
     setEditor({ordine_originale:r.ordine_originale??editor.ordine_originale,id:r.id,numero:r.numero,rev:r.revisione,dati:r.dati})
     setSnapshot(r)
     setPreview({key:fingerprint(r.dati),value:r.calcolo})
     setMsg('Bozza B-'+r.numero+' salvata · revisione '+r.revisione+(files.length?' · File allegati: '+files.length:''))
     const esci=afterSave.current
     closeModal()
     if(esci)esci()
     else await elenco()
   }catch(e){
     // Conserva i file selezionati per correggere un errore o riprovare lo stesso invio.
     setModalError(errmsg(e))
   }finally{setBusy(false);actionLock.current=false}
 }
 async function showCustomer(){if(!d?.cliente_id)return;openModal('customer');const seq=++modalSeq.current;setModalBusy(true);setDetail(null);try{const r=await request<SchedaCliente>('/api/clienti/'+encodeURIComponent(d.cliente_id)+q);if(seq===modalSeq.current)setDetail(r)}catch(e){if(seq===modalSeq.current)setModalError(errmsg(e))}finally{if(seq===modalSeq.current)setModalBusy(false)}}
 function showHistory(){if(selectedRow&&d?.cliente_id)openModal('history')}
 const abilitaCopia=!!(saved&&snapshot&&snapshot.calcolo.minime_rispettate&&snapshot.calcolo.imponibile>0&&snapshot.calcolo.righe.every(r=>r.netto>0))
 async function download(cliente=false){
   if(!saved||!snapshot||(cliente&&(!scrivi||!abilitaCopia)))return
   try{
     const {pdfBozza}=await import('./lib/pdf-bozza')
     pdfBozza(snapshot,nomeMandante,cliente).save('Agenda-'+(cliente?'Riepilogo':'Bozza')+'-B-'+snapshot.numero+'-rev-'+snapshot.revisione+'.pdf')
   }catch(e){setError(errmsg(e))}
 }
 function insertRow(){if(!d||!d.cliente_id||d.righe.length>=MAX_RIGHE_BOZZA)return;setInsert(Math.min(active,d.righe.length));focusArticle()}
 const canSort=scrivi&&!busy&&!!d&&d.righe.length>1
 function ordina(option:SortOption){
   if(!d||!canSort||modal!=='sort')return
   const righe=sortRows(d.righe,names,option.by,verso)
   const criterio=option.label.toLowerCase()+' in ordine '+(verso==='asc'?'crescente':'decrescente')
   if(righe!==d.righe){
     // La riga selezionata e il punto di inserimento seguono la singola occorrenza.
     const next=righe.indexOf(d.righe[active])
     const target=focusReturn.current
     if(target?.closest('.ap-lines')){
       const qty=qtyRefs.current[next]
       const discount=target instanceof HTMLInputElement&&target!==qtyRefs.current[active]
       focusReturn.current=discount?qty?.closest('tr')?.querySelector('[data-discount]')??null:qty
     }
     setActive(next)
     if(insert!==null&&d.righe[insert])setInsert(righe.indexOf(d.righe[insert]))
     cambia({...d,righe})
     setMsg('Righe ordinate per '+criterio+'. Premi F10 per salvare la bozza.')
   }else setMsg('Le righe sono già ordinate per '+criterio+'.')
   closeModal()
 }
 function dialogKeys(e:KeyboardEvent<HTMLElement>){
   if(modal==='review'&&e.key==='F10'){
     e.preventDefault();e.stopPropagation()
     if(calc&&!busy&&!e.repeat&&!e.nativeEvent.isComposing)moduloOriginali.current?.requestSubmit()
   }
   if(modal!=='sort'||e.nativeEvent.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
   const option=sortOptions.find(o=>o.key===e.key)
   if(option){e.preventDefault();e.stopPropagation();if(!e.repeat)ordina(option)}
 }
 function keys(e:KeyboardEvent<HTMLElement>){
   if(e.defaultPrevented||e.nativeEvent.isComposing||e.repeat||modal||busy||e.altKey||e.metaKey)return
   const run=(fn:()=>void)=>{e.preventDefault();fn()}
   if(e.key==='F9'||e.key==='F1')run(()=>openModal('help'))
   else if(!editor){if(e.key==='F4'&&scrivi)run(start);return}
   else if(e.key==='F2'&&e.shiftKey&&!e.ctrlKey&&canSort)run(()=>openModal('sort'))
   else if(e.key==='Escape')run(cancel)
   else if(e.key==='F10'&&scrivi)run(()=>void review())
   else if(e.key==='F5'&&e.shiftKey&&d?.cliente_id)run(()=>openModal('activity'))
   else if(e.key==='F5'||(e.key==='F4'&&e.shiftKey))run(()=>void showCustomer())
   else if(e.key==='F4'&&selectedRow)run(()=>openModal('article'))
   else if(e.key==='F6'&&!e.shiftKey&&d?.cliente_id)run(()=>openModal('conditions'))
   else if(e.key==='F7'&&e.shiftKey)run(()=>void showHistory())
   else if(e.key==='F7'&&scrivi)run(insertRow)
   else if(e.key==='F8'&&scrivi&&selectedRow)run(()=>openModal('remove'))
   else if(e.key==='F11'&&e.shiftKey&&saved)run(()=>void download())
   else if(e.key==='F11'&&!e.shiftKey)run(()=>{openModal('find')})
   else if(e.key==='F3')run(()=>{if(selectedRow)openModal('listini');else customerRef.current?.focus()})
   else if(e.ctrlKey&&e.key==='Home'&&d?.righe.length)run(()=>focusQty(0))
   else if(e.ctrlKey&&e.key==='End')run(focusArticle)
   else if(e.key==='Enter'&&e.target===refRef.current)run(focusArticle)
   else if(e.key==='Enter'&&e.target instanceof HTMLInputElement&&e.target.closest('.ap-fields'))run(()=>{const fields=Array.from(e.target instanceof HTMLElement?e.target.closest('.ap-fields')?.querySelectorAll<HTMLElement>('input:not(:disabled), textarea:not(:disabled)')??[]:[]);const next=fields[fields.indexOf(e.target as HTMLElement)+1];if(next)next.focus();else focusArticle()})
 }
  const actions=<div className="ap-keybar"><button className="ap-secondary" data-tooltip={saved?'Scarica il PDF della bozza (Maiusc + F11)':'Salva la bozza per scaricare il PDF'} onClick={()=>void download()} disabled={!saved||busy}><Download size={17}/> PDF bozza</button>
 {scrivi&&<button type="button" className="ap-secondary" data-tooltip="Scarica il riepilogo cliente senza note interne né allegati" disabled={busy||!abilitaCopia} onClick={()=>void download(true)}><Download size={17}/> PDF cliente</button>}
 {scrivi&&<button className="ap-secondary" disabled={busy||!abilitaCopia} title="Salva rispettando i minimi prima di preparare il riepilogo" onClick={()=>openModal('email')}>Riepilogo via email</button>}<button data-tooltip="Mostra le scorciatoie da tastiera (F9)" onClick={()=>openModal('help')} className="ap-secondary" disabled={busy}><Keyboard size={16}/> Tasti <kbd>F9</kbd></button><button className="ap-secondary" onClick={cancel} disabled={busy}>{dirty?'Annulla senza salvare':'Chiudi'} <kbd>Esc</kbd></button>{scrivi&&<button className="ap-primary ml-auto" disabled={busy} onClick={()=>void review()}>Controlla e salva <kbd>F10</kbd></button>}</div>
 const rowTools=d&&<div className="ap-panel-head ap-row-tools"><button className="ap-secondary" disabled={!scrivi||busy||!d.cliente_id||d.righe.length>=MAX_RIGHE_BOZZA} data-tooltip="Inserisci un articolo prima della riga selezionata (F7)" onClick={insertRow}><Plus size={16}/> Inserisci <kbd>F7</kbd></button><button className="ap-secondary" disabled={!selectedRow||busy} data-tooltip="Consulta lo storico dell’articolo selezionato (Maiusc + F7)" onClick={showHistory}><History size={16}/> Storico <kbd>⇧ F7</kbd></button><button className="ap-secondary" disabled={!selectedRow||busy} onClick={()=>openModal('listini')}>Listini <kbd>F3</kbd></button><button className="ap-secondary" disabled={!d.cliente_id||busy} data-tooltip="Consulta le condizioni del cliente (F6)" onClick={()=>openModal('conditions')}><SlidersHorizontal size={16}/> Condizioni <kbd>F6</kbd></button><button className="ap-secondary" disabled={!d.righe.length||busy} data-tooltip="Cerca una riga nell’ordine (F11)" onClick={()=>{openModal('find')}}><Search size={16}/> Cerca riga <kbd>F11</kbd></button>
 {scrivi&&<button type="button" className="ap-secondary" aria-keyshortcuts="Shift+F2" disabled={!canSort} onClick={()=>openModal('sort')}
  data-tooltip="Ordina per famiglia, codice articolo o quantità (Shift+F2)"><ArrowUpNarrowWide size={16}/> Ordinamento righe <kbd>⇧ F2</kbd></button>}
 </div>
 const pages=<div className="ap-panel-head"><span className="ap-muted">{lista.length} documenti visualizzati</span><div className="ap-actions">{scrivi&&<button className="ap-primary" disabled={busy} onClick={start}><Plus size={19}/> Nuovo ordine <kbd>F4</kbd></button>}<button className="ap-secondary" disabled={busy||!offset} onClick={()=>void elenco(Math.max(0,offset-50))}>Precedente</button><button className="ap-secondary" disabled={busy||!altre} onClick={()=>void elenco(offset+50)}>Successiva</button></div></div>
 return <section data-seg-cliente={client?.code} data-seg-ordine={editor?[origine?'Ordine '+origine.numero:'',editor.numero?'B-'+editor.numero+' rev. '+editor.rev:origine?.riordino?'Riordino':'Nuova bozza'].filter(Boolean).join(' · '):undefined} ref={workRef} tabIndex={-1} className="ap-work" onKeyDown={keys}>
 {error&&<div role="alert" className="ap-error"><AlertTriangle size={18}/>{error}</div>}
 {saved&&snapshot&&(snapshot.calcolo.imponibile<=0||snapshot.calcolo.righe.some(r=>r.netto<=0))&&<p role="alert" className="ap-warning">Valore nullo nella revisione salvata. Ricalcola e salva prima di preparare il riepilogo.</p>}
 {msg&&<div role="status" className="ap-success"><CheckCircle2 size={18}/>{msg}</div>}
 {!editor?<><div className="ap-page-heading"><div><div className="ap-eyebrow">Area commerciale / Order entry</div><h1>Ordini in preparazione</h1><p>Riprendi una bozza o acquisisci un nuovo ordine.</p></div></div>
 <div className="ap-panel"><div className="ap-panel-head"><div className="ap-input-group ap-list-search"><Search size={17}/><input aria-label="Cerca nelle bozze" data-f2="focus" readOnly={busy} maxLength={100} placeholder="Cliente, riferimento o numero…" value={listFilter} onChange={e=>setListFilter(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"||e.key==="F2"){e.preventDefault();e.stopPropagation();if(!e.repeat)void elenco()}}}/><kbd>F2</kbd></div><button className="ap-secondary" disabled={busy} onClick={()=>void elenco()}><RefreshCw size={16}/> Aggiorna</button></div>
 {pages}
 <div className="ap-scroll"><table className="ap-table"><thead><tr>{['Bozza','Cliente','Riferimento','Data ordine','Consegna indicativa','Imponibile','Rev.',''].map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{lista.map(b=><tr key={b.id} className="ap-click" onClick={()=>{if(!busy)void apri(b.id)}}><td><span className="ap-tag">B-{b.numero}</span><Promemoria disabled={busy} origine={{tipo:'bozza',id:b.id,revisione:b.revisione}} label={'bozza B-'+b.numero}/>{b.n_originali>0&&<small className="block ap-muted">Originali: {b.n_originali}</small>}</td><td className="font-semibold">{b.cliente_nome}</td><td>{b.riferimento||'—'}</td><td>{dateIt(b.data_ordine)}</td><td>{b.data_consegna?<time dateTime={b.data_consegna}>{dateIt(b.data_consegna)}</time>:'—'}</td><td className="ap-num">{money(b.imponibile)}</td><td>{b.revisione}<small className="block ap-muted">{b.inviata?'Riepilogo inviato · Rev. '+b.inviata+(b.inviata<b.revisione?' · Nuova revisione da comunicare':''):'Nessun invio visibile'}</small></td><td><button className="ap-secondary" disabled={busy} onClick={e=>{e.stopPropagation();void apri(b.id)}}>Apri <ChevronRight size={15}/></button></td></tr>)}</tbody></table></div>
 {!lista.length&&<div className="ap-empty"><FileText size={32}/><strong>{!loaded?'Caricamento bozze…':listFilter?'Nessuna bozza corrispondente':'Nessuna bozza in questa pagina'}</strong></div>}
 {pages}</div>
 </>:d&&<><div className="ap-page-heading"><div><button className="ap-back" onClick={cancel} disabled={busy}><ArrowLeft size={16}/> {origine?'Torna all’archivio':'Tutte le bozze'}</button><h1>{origine?(origine.riordino?'Riordino da ':'Modifica ordine ')+origine.numero+(editor.numero?' · B-'+editor.numero:''):editor.numero?'Bozza B-'+editor.numero:'Nuovo ordine'} <span className={'ap-tag '+(saved?'ap-tag-green':'')}>{saved?'Salvata · Rev. '+editor.rev:'In preparazione'}</span><Promemoria disabled={busy} origine={fonte??(originale?{tipo:'ordine',id:originale.id}:undefined)} label={fonte?'bozza B-'+editor.numero:'ordine '+(originale?.numero??'')}/></h1><p>{nomeMandante} · documento di collaudo</p>{origine&&<p className="ap-warning">Originale invariato ({money(origine.imponibile)}). {origine.riordino?'Nuova bozza indipendente. Verifica prezzi, unità di misura e condizioni attuali prima di salvare.':'Le modifiche vengono salvate in una bozza collegata, con prezzi ricalcolati sul listino selezionato.'}</p>}</div>{actions}</div>
 <div className="ap-panel"><div className="ap-panel-title">Cliente e testata <div className="ap-actions ml-auto"><button className="ap-text-btn" disabled={!d.cliente_id||busy} onClick={()=>openModal('activity')}>Storico cliente <kbd>⇧ F5</kbd></button><button className="ap-text-btn" disabled={!d.cliente_id||busy} onClick={()=>void showCustomer()}>Scheda cliente</button></div></div>
 <fieldset disabled={busy||!scrivi} className="ap-fields">
 <OrderLookup label="Cliente *" placeholder="Codice o parte della ragione sociale" selected={client?client.code+' · '+client.name:undefined} inputRef={customerRef} disabled={!scrivi||busy||!!origine||!!editor.ordine_originale} search={cercaClienti(request,mandante)} select={c=>{setClient(c);cambia({...d,cliente_id:c.id});focusArticle()}}/>
 <label className="ap-label">Riferimento cliente<input ref={refRef} maxLength={120} value={d.riferimento} onChange={e=>cambia({...d,riferimento:e.target.value})} placeholder="Facoltativo"/></label>
 <label className="ap-label">Data ordine *<input type="date" value={d.data_ordine} onChange={e=>cambia({...d,data_ordine:e.target.value})}/></label>
 <label className="ap-label">Listino *<input type="number" min={2000} max={2100} value={d.anno_listino||''} onChange={e=>cambia({...d,anno_listino:Number(e.target.value)})}/></label>
 <div className="ap-data-consegna">
  <div className="ap-data-campo">
   <label className="ap-label">Data indicativa di consegna (facoltativa)
    <input type="date" ref={dataConsegna} aria-describedby="ap-data-uso" max="9999-12-31" value={d.data_consegna??''}
      onChange={e=>cambia({...d,data_consegna:e.target.value||undefined,data_consegna_cliente:undefined})}/>
   </label>
   {d.data_consegna&&scrivi&&<button type="button" className="ap-text-btn" aria-label="Rimuovi data di consegna"
     onClick={()=>{cambia({...d,data_consegna:undefined,data_consegna_cliente:undefined});dataConsegna.current?.focus()}}>Rimuovi</button>}
  </div>
  <div className="ap-data-uso">
   <span id="ap-data-uso">Dopo il salvataggio trovi la data in I miei promemoria → Consegne.</span>
   {d.data_consegna&&<label><input type="checkbox" checked={!!d.data_consegna_cliente}
     onChange={e=>cambia({...d,data_consegna_cliente:e.target.checked?true:undefined})}/>
     Mostra la data anche nel PDF cliente</label>}
   {d.data_consegna&&d.data_consegna<d.data_ordine&&<span role="status" className="ap-warning">La consegna indicativa precede la data dell’ordine.</span>}
  </div>
  <button className="ap-secondary ap-more" type="button" aria-expanded={extra} onClick={()=>setExtra(!extra)}><SlidersHorizontal size={16}/> {extra?'Nascondi dettagli':'Consegna e note'}</button>
 </div>
 {extra&&<div className="ap-extra-fields">{campi.map(([k,label,max])=><label className={'ap-label '+(k==='note'?'ap-wide':'')} key={k}>{label}{k==='note'?<textarea rows={2} maxLength={max} value={d[k]} onChange={e=>cambia({...d,[k]:e.target.value})}/>:<input maxLength={max} value={d[k]} onChange={e=>cambia({...d,[k]:e.target.value})}/>}</label>)}</div>}
 </fieldset>
 <StoricoOriginali originali={snapshot?.originali} ordine={editor.id} mandante={mandante} request={request}/>
 </div>
 <div className="ap-panel"><div className="ap-panel-title">Righe ordine ({d.righe.length}){d.righe.length>=MAX_RIGHE_BOZZA&&<small className="ap-muted ml-auto">Limite raggiunto</small>}</div>
 {rowTools}
 <div className="ap-scroll"><table className="ap-table ap-lines"><thead><tr><th>#</th><th>Codice / descrizione</th><th>Quantità</th><th>Listino</th><th>Condizione</th>{manuale&&<th>Sc. man. %</th>}<th>Netto unit.</th><th>Importo</th><th></th></tr></thead>
 <tbody>{d.righe.map((r,i)=>{const a=names[r.articolo_id],p=calc?.righe[i],unica=uniche.articoli?.has(r.articolo_id);return <tr key={i} className={i===active?(r===trovata?'ap-active-row ap-found-row':'ap-active-row'):''} onClick={()=>setActive(i)} onFocus={()=>setActive(i)}><td className="ap-muted">{i+1}<Promemoria disabled={busy} label={'riga '+(i+1)} origine={fonte?{...fonte,posizione:i+1}:originale?.righeOriginali?.[i]?{tipo:'riga',id:originale.righeOriginali[i],ordine:originale.id}:undefined}/></td><td>
 <div className="ap-line-article">
  <button type="button" className="ap-icon-btn ap-line-history" aria-haspopup="dialog"
   data-tooltip="Storico vendite al cliente · ultimi 24 mesi"
   aria-label={'Storico vendite di '+(a?.code??p?.codice??'articolo')+' al cliente, ultimi 24 mesi, riga '+(i+1)}
   disabled={busy||!d.cliente_id||uniche.inAttesa} onClick={e=>{setActive(i);openModal('sales');focusReturn.current=e.currentTarget}}>
   <History size={18} aria-hidden="true"/>
  </button>
  <button type="button" data-tooltip="Apri la scheda articolo (F4)" disabled={busy} className="ap-line-name" onClick={e=>{setActive(i);openModal('article');focusReturn.current=e.currentTarget}}><strong>{a?.code??p?.codice??'Articolo'}</strong><span>{a?.name??p?.descrizione??''}{a?.detail&&<> <FamilyCode codice={a.detail} descrizione={a.descrizioneFamiglia}/></>}</span></button>
 </div>
 {unica&&<small className="ap-sale-only">Unica vendita negli ultimi 2 anni</small>}
 {p?.promo?.nome&&<small className={p.promo.applicata?'ap-sale-only':'ap-warning'}>{p.promo.nome} · {p.promo.applicata?
  <>da {money(p.promo.ordinario!,3)} a {money(p.netto,3)} · risparmi {money(p.promo.risparmio!)} sulla riga</>:
  <>{p.promo.motivo}{p.promo.prezzo!=null?' · promo '+money(p.promo.prezzo,3):''}</>}</small>}
 {p?.promo?.prossima&&<div className="ap-promo-tip">
  <strong>{p.promo.prossima.nome} · {p.promo.prossima.mancano===1?'manca':'mancano'} {p.promo.prossima.mancano.toLocaleString('it-IT')} {p.um}</strong>
  <small>A {p.promo.prossima.quantita.toLocaleString('it-IT')} {p.um} · {money(p.promo.prossima.netto,3)} cad.</small>
  <small>Riga {money(p.importo)} → {money(p.promo.prossima.importo)} ({p.promo.prossima.delta>0?'+':''}{money(p.promo.prossima.delta)})</small>
  {scrivi&&!saved&&<button type="button" className="ap-text-btn" disabled={busy} onClick={()=>riga(i,{...r,quantita:String(p.promo!.prossima!.quantita)})}>Porta a {p.promo.prossima.quantita.toLocaleString('it-IT')} {p.um}</button>}
 </div>}
 {p?.avviso&&<span className="ap-warning">{p.avviso}</span>}{p?.sotto_minima&&<span className="ap-warning">Minimo {p.minima} {p.um}</span>}</td><td><input aria-label={'Quantità riga '+(i+1)} ref={el=>{qtyRefs.current[i]=el}} disabled={!scrivi||busy} inputMode="decimal" value={r.quantita} onFocus={e=>e.target.select()} onChange={e=>riga(i,{...r,quantita:e.target.value.replace(',','.')})} onKeyDown={e=>{if(e.nativeEvent.isComposing)return;if(e.key==='Enter'){e.preventDefault();if(Number(r.quantita)>0&&/^\d{1,7}(\.\d{1,3})?$/.test(r.quantita))focusArticle();else setError('Quantità non valida nella riga '+(i+1))}}}/>{p&&<small className="ap-muted">{p.um}</small>}</td><td className="ap-num">{p?money(p.listino,3):'—'}</td><td>{p?<><span className={'ap-tag '+(p.fonte==='promo'||p.fonte==='netto'?'ap-tag-green':'')}>{priceSource(p.fonte)}</span><small className="ap-muted block">{p.sconto}</small></>:'—'}</td>{manuale&&<td><input data-discount aria-label={'Sconto manuale riga '+(i+1)} disabled={busy||!scrivi} inputMode="decimal" placeholder="Auto" value={r.sconto_manuale??''} onFocus={e=>e.target.select()} onChange={e=>riga(i,{...r,sconto_manuale:e.target.value.replace(',','.')||null})} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();focusArticle()}}}/></td>}<td className="ap-num">{p?money(p.netto,3):'—'}</td><td className="ap-num font-semibold">{p?money(p.importo):'—'}</td><td><button className="ap-icon-btn" aria-label={'Rimuovi riga '+(i+1)} disabled={!scrivi||busy} onClick={()=>{setActive(i);openModal('remove')}}><Trash2 size={16}/></button></td></tr>})}</tbody></table></div>
 {!d.righe.length&&<div className="ap-empty ap-compact"><span>Cerca per codice o descrizione e seleziona un articolo.</span></div>}
 {scrivi&&<div className="ap-add-line"><ArticleLookup request={request} mandante={mandante} label={insert===null?'Aggiungi articolo · codice o descrizione':'Articolo prima della riga '+(insert+1)} inputRef={articleRef} disabled={busy||!d.cliente_id||d.righe.length>=MAX_RIGHE_BOZZA} select={addArticle}/><p className="ap-muted">Codice <kbd>Invio</kbd> quantità <kbd>Invio</kbd> nuovo codice {insert!==null&&<button className="ap-text-btn" onClick={()=>setInsert(null)}>Annulla inserimento</button>}</p></div>}
 {rowTools}</div>
 <div className="ap-total-bar"><div>{calc?<><span className="ap-status"><CheckCircle2 size={16}/>{saved?'Snapshot salvato':'Prezzi verificati dal server'}</span>{!calc.minime_rispettate&&<p className="ap-warning">Quantità minima non rispettata. Salvataggio provvisorio consentito.</p>}</>:<span className="ap-muted">{priceError|| (d.righe.length?'Prezzi in aggiornamento o dati incompleti':'In attesa delle righe ordine')}</span>}<p className="ap-muted">IVA e inoltro non operativi in collaudo.</p></div><div className="ap-totals"><div><small>Somma righe</small><strong>{calc?money(calc.lordo):'—'}</strong></div><div><small>Sconto testata</small><strong>{calc?calc.sconto_testata+'%':'—'}</strong></div><div className="ap-grand"><small>Imponibile</small><strong>{calc?money(calc.imponibile):'—'}</strong></div></div></div>
 {actions}
 </>}
 <Dialog open={modal!==null} onOpenChange={v=>{if(!v&&!busy&&!sending)closeModal()}}><DialogContent className={'ap-dialog '+(['conditions','email','sales','history','listini','activity','article'].includes(modal??'')?'ap-dialog-wide':modal==='sort'?'ap-sort-dialog':'')} onKeyDown={dialogKeys} onCloseAutoFocus={e=>{e.preventDefault();dopoChiusura()}} onEscapeKeyDown={e=>{if(busy)e.preventDefault()}}>
 <DialogTitle>{({sort:'Ordinamento righe',email:'Riepilogo ordine raccolto via email',review:'Controllo finale',conditions:'Condizioni cliente',help:'Comandi da tastiera',sales:'Storico vendite · '+(client?.name||client?.code||'Cliente')+' · ultimi 24 mesi',history:'Storico e confronto articolo',customer:'Scheda cliente',article:'Scheda articolo',find:'Ricerca nelle righe',remove:'Rimuovere la riga?',discard:'Abbandonare le modifiche?',listini:'Listini e condizioni registrate',activity:'Storico cliente e fatture'})[modal??'help']}</DialogTitle><DialogDescription>{modal==='sort'?'Scegli il verso, poi il criterio con un clic o con 1, 2 o 3.':modal==='review'?nomeMandante+' · Salva una revisione senza inoltrare l’ordine.':nomeMandante+' · Ambiente di collaudo'}</DialogDescription>
 {modal==='sort'&&<>
  <div className="ap-direction" role="group" aria-label="Verso di ordinamento">
   <button type="button" className="ap-folder" aria-pressed={verso==='asc'} onClick={()=>impostaVerso('asc')}>↑ Crescente</button>
   <button type="button" className="ap-folder" aria-pressed={verso==='desc'} onClick={()=>impostaVerso('desc')}>↓ Decrescente</button>
  </div>
  <div className="ap-sort-options">{sortOptions.map(o=>
   <button key={o.key} type="button" className="ap-secondary" aria-keyshortcuts={o.key} onClick={()=>ordina(o)} disabled={!canSort}>
    <kbd>{o.key}</kbd><span>{o.label}<small>{o.hint}</small></span><ChevronRight size={17} aria-hidden="true"/>
   </button>)}</div>
  <div className="ap-actions"><button type="button" className="ap-text-btn" onClick={closeModal}>Annulla <kbd>Esc</kbd></button></div>
 </>}
 {modal!=='review'&&modalError&&<div role="alert" className="ap-error">{modalError}</div>}{modalBusy&&<p>Caricamento…</p>}
 {modal==='review'&&<>{calc?<><div className="ap-review">
   <div><strong>{calc.cliente.nome}</strong>
    <span>{d?.righe.length === 1 ? '1 riga' : d?.righe.length+' righe'} · {dateIt(d?.data_ordine??'')}</span></div>
   <div><span>Imponibile verificato</span><strong className="ap-review-total">{money(calc.imponibile)}</strong></div>
   {d?.data_consegna&&<p>Consegna indicativa del <b>{dateIt(d.data_consegna)}</b> · {d.data_consegna_cliente?'Anche nel PDF cliente':'Solo uso interno'}</p>}
   {!calc.minime_rispettate&&<p className="ap-warning">Minime non rispettate. La bozza resta da completare.</p>}
 </div>
 <AllegaOriginali modulo={moduloOriginali} chiedi={editor?.rev===0} presenti={snapshot?.originali?.length??0}
   occupato={busy} errore={modalError} azzeraErrore={()=>setModalError('')} annulla={closeModal} salva={files=>void salva(files)}/>
 </>:<button className="ap-secondary" onClick={closeModal} disabled={busy}>Torna alla bozza e ricalcola</button>}</>}
 {modal==='email'&&saved&&snapshot&&<div className="ap-work"><Compose request={request} mandante={mandante} ordine={snapshot} nome={nomeMandante} lock={setSending} extra={<button type="button" className="ap-secondary" disabled={sending} onClick={closeModal}>Chiudi</button>}/></div>}
 {modal==='conditions'&&d?.cliente_id&&<CondizioniCliente request={request} mandante={mandante} cliente={d.cliente_id}
   giorno={d.data_ordine} anno={d.anno_listino}/>}
 {modal==='help'&&<div className="ap-shortcuts">{shortcuts.map(([k,t])=><div key={k}><kbd>{k}</kbd><span>{t}</span></div>)}<p className="ap-muted">Alcuni tasti F sono riservati dal browser. I pulsanti equivalenti restano disponibili.</p></div>}
 {modal==='sales'&&selectedRow&&d?.cliente_id&&<>
  <div className="ap-sales-context">
   <div><small>Articolo</small><strong>{names[selectedRow.articolo_id]?.code} · {names[selectedRow.articolo_id]?.name}</strong></div>
  </div>
  <CustomerArticleSales key={mandante+d.cliente_id+selectedRow.articolo_id} request={request} q={q}
    cliente={d.cliente_id} articolo={selectedRow.articolo_id} attuale={calc?.righe[active]}
    dataOrdine={d.data_ordine} annoListino={d.anno_listino}
    documento={editor?.numero?'Bozza B-'+editor.numero:origine?.riordino?'Riordino da n. '+origine.numero:origine?'Modifica n. '+origine.numero:'Nuova bozza'}/>
  <div className="ap-actions"><button type="button" className="ap-secondary" onClick={closeModal}>Torna all’ordine <kbd>Esc</kbd></button></div>
 </>}
 {modal==='history'&&selectedRow&&d?.cliente_id&&<><p>{client?.name} · {names[selectedRow.articolo_id]?.code}</p><ArticleHistory attuale={calc?.righe[active]} request={request} q={q} cliente={d.cliente_id} articolo={selectedRow.articolo_id}/></>}
 {modal==='listini'&&selectedRow&&d&&<ArticlePrices request={request} q={q} cliente={d.cliente_id} articolo={selectedRow.articolo_id} anno={d.anno_listino}/>}
 {modal==='activity'&&d?.cliente_id&&<><strong>{client?.name}</strong><CustomerActivity request={request} q={q} cliente={d.cliente_id} anno={Number(d.data_ordine.slice(0,4))}/></>}
 {modal==='customer'&&detail&&<dl className="ap-details">{[['Cliente',detail.codice_cliente+' · '+detail.ragione_sociale],['Indirizzo',detail.indirizzo+' '+detail.cap+' '+detail.citta],['Pagamento',detail.pagamento],['Porto',detail.porto==='Franco'&&detail.sopra_euro?'Franco sopra '+money(detail.sopra_euro):detail.porto],['Referente',detail.referente],['Telefono',detail.telefono],['Email',detail.email],['Note',detail.note]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v||'—'}</dd></div>)}</dl>}
 {modal==='article'&&selectedRow&&d&&<ArticleCard request={request} q={q} cliente={d.cliente_id} nomeCliente={client?.name}
   articolo={selectedRow.articolo_id} anno={d.anno_listino} chiudi={closeModal}
   riga={calc?.righe[active]&&{...calc.righe[active],valuta:'EUR',condizione:priceSource(calc.righe[active].fonte)+' · '+calc.righe[active].sconto}}/>}
 {modal==='find'&&d&&<CercaRiga righe={d.righe} articoli={names} vai={vaiAllaRiga}/>}
 {modal==='remove'&&<><p>Verrà eliminata soltanto la riga {active+1} dalla bozza corrente.</p><div className="ap-actions"><button className="ap-secondary" onClick={closeModal}>Annulla</button><button className="ap-danger" onClick={()=>{if(d){cambia({...d,righe:d.righe.filter((_,i)=>i!==active)});setActive(Math.max(0,Math.min(active,d.righe.length-2)));setInsert(null);closeModal();focusArticle()}}}>Rimuovi riga</button></div></>}
 {modal==='discard'&&<><p>Le modifiche non salvate saranno perse. Le revisioni già registrate rimangono nel database.</p><div className="ap-actions"><button className="ap-secondary" onClick={closeModal}>Continua a lavorare</button><button className="ap-danger" onClick={closeEditor}>Abbandona modifiche</button></div></>}
 </DialogContent></Dialog>
 </section>
}
