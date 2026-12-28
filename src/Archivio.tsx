import {StoricoOriginali} from './components/OriginaliOrdine'
import type {OriginaleOrdine} from './lib/originali'
import {Promemoria} from './Promemoria'
import {CustomerArticleSales} from './components/CommercialLookup'
import {ArticleCard,FamilyCode} from './components/ArticleCard'
import {Dialog,DialogContent,DialogDescription,DialogTitle} from './components/ui/dialog'
import OrderEntry,{type Origine} from './OrderEntry'
import {daArchivio,scontoRigaStorica,type RigaStorica as Riga} from './lib/storico'
import {type BozzaSalvata} from './lib/bozze'
import {Fragment,useEffect,useRef,useState} from 'react'
import {ChevronDown,ChevronUp,Search,History,Download} from 'lucide-react'
import {dateIt} from './lib/order-entry'
type Doc={collegati?:{id:string;numero:string;valuta:string;data_ordine:string}[]|null;cliente_mandante_id:string;codice_cliente:string;bozza_numero?:number;bozza_rev?:number;id:string;numero:string;ragione_sociale:string|null;data_ordine?:string;data_documento?:string;stato?:string;natura?:string;imponibile:string;valuta:string}
type Props={bloccaNavigazione:(locked:boolean)=>void;mandante:{id:string;nome:string;ordini:boolean;fatture:boolean;bozze:boolean;sconto_manuale:boolean;clienti:boolean;articoli:boolean};request:<T>(path:string,init?:RequestInit)=>Promise<T>}
const prezzo=(s:string,min:number)=>Number(s).toLocaleString('it-IT',{minimumFractionDigits:min,maximumFractionDigits:min===2?2:6})
const errore=(e:unknown)=>e instanceof Error?e.message:'Consultazione non disponibile'
function Righe({id,numero,request,valuta,riordina,mandante,doc}:{mandante:Props['mandante'];doc:Doc;id:string;numero:string;request:Props['request'];valuta:string;riordina?:(rows:Riga[])=>void}){
 const [errorePdf,segnalaPdf]=useState('')
 const [vendite,storico]=useState<Riga>()
 const [scheda,apri]=useState<Riga>()
 const ultimo=useRef<HTMLButtonElement>(null)
 const [originali,mostraOriginali]=useState<OriginaleOrdine[]>([])
 const [rows,set]=useState<Riga[]>(),[error,fail]=useState('')
 useEffect(()=>{
  let live=true
  void request<{dati:Riga[];originali?:OriginaleOrdine[]}>('/api/ordini/'+id+'/righe').then(r=>{if(live){set(r.dati);mostraOriginali(r.originali??[])}}).catch(e=>{if(live)fail(errore(e))})
  return()=>{live=false}
 },[id,request])
 async function scarica(){
  if(!rows?.length||doc.id!==id||!doc.data_ordine)return
  segnalaPdf('')
  try{
   const {pdfStorico}=await import('./lib/pdf-bozza')
   const {nomeFile}=await import('./lib/pdf-agenda')
   pdfStorico(doc,mandante.nome,rows).save('Agenda-Ordine-'+nomeFile(numero)+'-'+doc.data_ordine+'.pdf')
  }catch(e){segnalaPdf(errore(e))}
 }
 return <tr className="ap-inline" id={'righe-'+id}><td colSpan={6}>
  <div className="ap-actions"><strong>Ordine {numero} · Righe ordine ({rows?.length??'…'}) · Originale</strong><Promemoria origine={{tipo:'ordine',id}} label={'ordine '+numero}/>
  {doc.id===id&&doc.data_ordine&&!!rows?.length&&<button type="button" className="ap-secondary" onClick={()=>void scarica()}>
   <Download size={16}/> PDF ordine storico</button>}
  {riordina&&!!rows?.length&&<button type="button" className="ap-primary" onClick={()=>riordina(rows)}>Crea nuova bozza</button>}</div>
  {errorePdf&&<p role="alert" className="ap-error">{errorePdf}</p>}
  <StoricoOriginali originali={originali} ordine={id} mandante={mandante.id} request={request}/>
  {riordina&&!!rows?.length&&<p className="ap-muted">Copia articoli e quantità con la data di oggi. La nuova bozza usa le condizioni attuali e lascia invariato l’originale.</p>}
  {error?<p role="alert">{error}</p>:!rows?<p role="status">Caricamento…</p>:!rows.length?<p>Nessuna riga disponibile.</p>:
  <table className="ap-table" aria-label={'Righe ordine '+numero}><thead><tr>{['Codice','Descrizione','Quantità','Listino','Sconti','Netto unitario','Importo'].map(x=><th key={x}>{x}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={r.id}><td><div className="ap-line-article">
   {mandante.ordini&&mandante.articoli&&doc.cliente_mandante_id&&r.articolo_id&&
    <button type="button" className="ap-icon-btn ap-line-history" aria-haspopup="dialog"
      data-tooltip="Storico vendite al cliente · ultimi 24 mesi" aria-label={'Storico vendite di '+r.codice_snapshot+' al cliente, ultimi 24 mesi'}
      onClick={e=>{ultimo.current=e.currentTarget;storico(r)}}><History size={18}/></button>}
   {mandante.articoli&&mandante.clienti&&r.articolo_id?
    <button type="button" className="ap-text-btn ap-code-link" data-tooltip="Apri la scheda articolo" onClick={e=>{ultimo.current=e.currentTarget;apri(r)}}>{r.codice_snapshot}</button>
    :<b title={r.articolo_id?'Scheda non abilitata':'Articolo non collegato al catalogo'}>{r.codice_snapshot}</b>}<Promemoria origine={{tipo:'riga',id:r.id,ordine:id}} label={'riga '+r.codice_snapshot+' ordine '+numero}/></div></td><td>{r.descrizione_snapshot}{r.famiglia&&<> <FamilyCode codice={r.famiglia} descrizione={r.descrizione_famiglia}/></>}</td>
   <td>{Number(r.quantita).toLocaleString('it-IT',{maximumFractionDigits:6})} {r.um}</td>
   <td className="ap-num">{prezzo(r.listino_unitario,3)} {valuta}</td><td>{scontoRigaStorica(r)}</td>
   <td className="ap-num">{prezzo(r.netto_unitario,3)} {valuta}</td><td className="ap-num">{prezzo(r.importo,2)} {valuta}</td></tr>)}</tbody></table>}
 {vendite?.articolo_id&&<Dialog open onOpenChange={v=>{if(!v)storico(undefined)}}>
  <DialogContent className="ap-dialog ap-dialog-wide" onCloseAutoFocus={e=>{e.preventDefault();ultimo.current?.focus()}}>
   <DialogTitle>Storico vendite · {doc.ragione_sociale||doc.codice_cliente||'Cliente'} · ultimi 24 mesi</DialogTitle>
   <DialogDescription>{mandante.nome} · Ordine originale {numero}</DialogDescription>
   <div className="ap-sales-context"><div><small>Articolo</small><strong>{vendite.codice_snapshot} · {vendite.descrizione_snapshot}</strong></div></div>
   <CustomerArticleSales key={vendite.id} request={request} q={'?mandante='+mandante.id} cliente={doc.cliente_mandante_id} articolo={vendite.articolo_id}
     originale={{...vendite,valuta}} documento={'N. '+numero+' · Originale'}
     dataOrdine={doc.data_ordine??doc.collegati?.find(o=>o.id===id)?.data_ordine??''}/>
   <div className="ap-actions"><button type="button" className="ap-secondary" onClick={()=>storico(undefined)}>Torna alle righe <kbd>Esc</kbd></button></div>
  </DialogContent>
 </Dialog>}
 {scheda?.articolo_id&&<Dialog open onOpenChange={v=>{if(!v)apri(undefined)}}>
  <DialogContent className="ap-dialog ap-dialog-wide" onCloseAutoFocus={e=>{e.preventDefault();ultimo.current?.focus()}}>
   <DialogTitle>Scheda articolo</DialogTitle><DialogDescription>{mandante.nome} · Ordine originale {numero}</DialogDescription>
   <ArticleCard request={request} q={'?mandante='+mandante.id} cliente={doc.cliente_mandante_id} nomeCliente={doc.ragione_sociale??doc.codice_cliente}
    articolo={scheda.articolo_id} chiudi={()=>apri(undefined)}
    riga={{netto:scheda.netto_unitario,quantita:scheda.quantita,listino:scheda.listino_unitario,um:scheda.um,valuta,
      condizione:'Sconti '+scontoRigaStorica(scheda)}}/>
  </DialogContent>
 </Dialog>}
 </td></tr>
}
export default function Archivio({mandante,request,bloccaNavigazione}:Props){
 const [edit,start]=useState<Origine>(),[loading,wait]=useState(false),[warning,warn]=useState('')
 const lock=useRef(false),last=useRef<HTMLButtonElement|null>(null)
 const allowed=mandante.bozze&&mandante.clienti&&mandante.articoli
 function prepara(o:Doc,rows:Riga[],riordino:boolean){
  if(!allowed||!o.ragione_sociale)throw Error('Cliente non disponibile per la bozza.')
  const dati=daArchivio(o,rows,riordino)
  const names=Object.fromEntries(rows.map((r,i)=>{
   const id=dati.righe[i].articolo_id
   return [id,{id,code:r.codice_snapshot,name:r.descrizione_snapshot,detail:r.famiglia??undefined,descrizioneFamiglia:r.descrizione_famiglia}]
  }))
  start({...o,id:riordino?crypto.randomUUID():o.id,riordino,dati,names,righeOriginali:rows.map(r=>r.id),
    client:{id:o.cliente_mandante_id,code:o.codice_cliente,name:o.ragione_sociale}})
 }
 function riordina(o:Doc,rows:Riga[]){
  if(lock.current)return
  try{
   warn('');prepara(o,rows,true);window.scrollTo(0,0)
  }catch(e){warn(errore(e))}
 }
 async function modifica(o:Doc){
  if(lock.current)return
  if(!allowed){open(o.id);warn('Sola consultazione. Modifica non abilitata per questa ditta.');return}
  lock.current=true;wait(true);warn('');bloccaNavigazione(true)
  try{
   if(o.bozza_numero){
    const snapshot=await request<BozzaSalvata>('/api/bozze/'+o.id+'?mandante='+mandante.id)
    const {dati,calcolo}=snapshot
    start({...o,dati,snapshot,client:{id:dati.cliente_id,code:calcolo.cliente.codice,name:calcolo.cliente.nome},
     names:Object.fromEntries(calcolo.righe.map(a=>[a.articolo_id,{id:a.articolo_id,code:a.codice,name:a.descrizione,...snapshot.famiglie?.[a.articolo_id]}]))})
   }else{
    const {dati:rows}=await request<{dati:Riga[]}>('/api/ordini/'+o.id+'/righe')
    prepara(o,rows,false)
   }
   window.scrollTo(0,0)
  }catch(e){warn(errore(e));open(o.id);bloccaNavigazione(false)}finally{wait(false);lock.current=false}
 }
 const [kind,pick]=useState(mandante.ordini?'ordini':'fatture'),[term,type]=useState(''),[offset,move]=useState(0)
 const [page,show]=useState<{dati:Doc[];altre:boolean}>(),[selected,open]=useState(''),[error,fail]=useState(''),[tick,refresh]=useState(0)
 const input=useRef<HTMLInputElement>(null)
 const [ordina,criterio]=useState(''),[verso,direzione]=useState('desc')
 const orders=kind==='ordini'
 const path='/api/'+kind+'?'+new URLSearchParams({mandante:mandante.id,offset:String(offset),q:term.trim(),...(ordina?{ordina,verso}:{})})
 useEffect(()=>{
  let live=true
  const timer=window.setTimeout(()=>{void request<{dati:Doc[];altre:boolean}>(path).then(r=>{if(live)show(r)}).catch(e=>{if(live)fail(errore(e))})},200)
  return()=>{live=false;window.clearTimeout(timer)}
 },[path,request,tick])
 if(edit)return <OrderEntry origine={edit} torna={()=>{start(undefined);refresh(n=>n+1);requestAnimationFrame(()=>last.current?.focus())}}
   mandante={mandante.id} nomeMandante={mandante.nome} scrivi={mandante.bozze} manuale={mandante.sconto_manuale} request={request} bloccaNavigazione={bloccaNavigazione}/>
 function reset(next=0){warn('');move(next);open('');show(undefined);fail('');refresh(n=>n+1)}
 const pager=page&&<div className="ap-panel-head"><span className="ap-muted" role="status">{page.dati.length?'Documenti '+(offset+1)+'–'+(offset+page.dati.length):'Nessun documento trovato.'}</span>
 <div className="ap-actions"><button className="ap-secondary" disabled={!offset} onClick={()=>reset(offset-50)}>Precedente</button>
 <button className="ap-secondary" disabled={!page.altre} onClick={()=>reset(offset+50)}>Successiva</button></div></div>
 return <><div className="ap-page-heading"><div><div className="ap-eyebrow">Area commerciale / Documenti</div><h1>Ordini e fatture</h1></div></div>
 <fieldset disabled={loading} className="ap-panel ap-archive min-w-0">
 <form className="ap-panel-head ap-archive-search" onSubmit={e=>{e.preventDefault();reset()}}>
 <label className="ap-label">Archivio<select value={kind} onChange={e=>{pick(e.target.value);reset()}}>
 <option value="ordini" disabled={!mandante.ordini}>Ordini</option><option value="fatture" disabled={!mandante.fatture}>Fatture</option></select></label>
 <label className="ap-label">Cerca in {kind} · F2<input ref={input} data-f2="focus" type="search" maxLength={100} value={term} onChange={e=>{type(e.target.value);reset()}}
 placeholder={orders?'Cliente, codice articolo o numero ordine':'Cliente, n. fattura, ordine o articolo collegato'}/></label>
 <button className="ap-primary"><Search size={16}/> Cerca</button>
 <button type="button" className="ap-secondary" onClick={()=>{type('');criterio('');direzione('desc');reset();input.current?.focus()}}>Azzera</button>
 </form>
 <div className="ap-doc-sort">
  <label className="ap-label">Ordina per <select value={ordina||'data'} onChange={e=>{criterio(e.target.value);reset()}}>
   <option value="data">Data</option><option value="numero">Numero</option><option value="cliente">Cliente</option>
   <option value="imponibile">Imponibile</option><option value="stato">{orders?'Stato':'Natura'}</option>
  </select></label>
  <div className="ap-direction" role="group" aria-label="Verso di ordinamento">
   <button type="button" className="ap-folder" aria-pressed={verso==='asc'} onClick={()=>{criterio(ordina||'data');direzione('asc');reset()}}>↑ Crescente</button>
   <button type="button" className="ap-folder" aria-pressed={verso==='desc'} onClick={()=>{criterio(ordina||'data');direzione('desc');reset()}}>↓ Decrescente</button>
  </div>
 </div>
 {orders&&<p className="ap-muted px-4">{allowed?'Clic sulla riga per modificare l’ordine. Apri “Righe” per consultare i valori originali o creare una nuova bozza.':'Clic sulla riga per consultare i dettagli.'}</p>}
 {loading&&<p role="status" className="px-4">Apertura ordine…</p>}
 {warning&&<p role="alert" className="ap-warning">{warning}</p>}
 {!orders&&<p className="ap-muted px-4">La ricerca per articolo e numero ordine vale per le fatture con ordini collegati e consultabili.</p>}
 {error?<div className="ap-error" role="alert">{error}</div>:!page?<p className="ap-empty" role="status">Ricerca in corso…</p>:<>
 {pager}
 {!!page.dati.length&&<div className="ap-scroll"><table className="ap-table"><thead><tr>{['Numero','Cliente','Data',orders?'Stato':'Natura','Imponibile',''].map(c=><th key={c}>{c}</th>)}</tr></thead>
 <tbody>{page.dati.map(r=><Fragment key={r.id}>
 <tr data-seg-ordine={selected===r.id?r.numero:undefined} data-seg-cliente={selected===r.id?r.codice_cliente:undefined} className={(orders?'ap-click ':'')+(selected===r.id?'ap-open-row':'')} onClick={orders?e=>{last.current=e.currentTarget.querySelector('button');void modifica(r)}:undefined}>
 <td>{orders?<button type="button" className="ap-text-btn" aria-label={(allowed?'Modifica ordine ':'Apri ordine ')+r.numero}>{r.numero}</button>:<strong>{r.numero}</strong>}{orders&&<Promemoria origine={{tipo:'ordine',id:r.id}} label={'ordine '+r.numero}/>}
 {r.bozza_numero&&<span className="ap-tag block">Bozza B-{r.bozza_numero} · rev. {r.bozza_rev}</span>}</td><td>{r.ragione_sociale??'—'}</td>
 <td>{dateIt(r.data_ordine??r.data_documento??'')}</td><td><span className="ap-tag">{(r.stato??r.natura??'').replaceAll('_',' ')}</span></td>
 <td className="ap-num">{Number(r.imponibile).toLocaleString('it-IT',{minimumFractionDigits:2})} {r.valuta}</td>
 <td>{(orders||!!r.collegati?.length)&&<button aria-expanded={selected===r.id} aria-controls={orders&&selected===r.id?'righe-'+r.id:undefined} onClick={e=>{e.stopPropagation();warn('');last.current=e.currentTarget;open(selected===r.id?'':r.id)}} className="ap-secondary">
 {selected===r.id?<>Chiudi righe <ChevronUp size={15}/></>:<>{orders?'Righe':'Ordini collegati ('+r.collegati?.length+')'} <ChevronDown size={15}/></>}</button>}</td></tr>
 {selected===r.id&&!orders&&r.collegati?.map(o=><Righe key={o.id} mandante={mandante} doc={r} id={o.id} numero={o.numero} valuta={o.valuta} request={request}/>)}
 {selected===r.id&&orders&&<Righe mandante={mandante} doc={r} id={r.id} numero={r.numero} valuta={r.valuta} request={request} riordina={allowed?rows=>riordina(r,rows):undefined}/>}</Fragment>)}</tbody></table></div>}
 {!!page.dati.length&&pager}
 </>}
 </fieldset></>
}
