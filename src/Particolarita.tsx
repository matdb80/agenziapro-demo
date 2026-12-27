import {useUscita} from './lib/uscita'
import CondizioniCliente from './components/CondizioniCliente'
import {verificaFasce,applicata,fmt,num,prezzo,quantitaValida,tipi,valuta,type Row,type Fascia} from './lib/fasce'
import {money} from './lib/order-entry'
import {cercaClienti} from './lib/ricerca'
import {useEffect,useRef,useState} from 'react'
import OrderLookup,{type LookupItem} from './components/OrderLookup'
import ArticleLookup from './components/ArticleLookup'
type Props={mandante:string;request:<T>(path:string,init?:RequestInit)=>Promise<T>;bloccaNavigazione:(v:boolean)=>void;scrivi:boolean}
type Data={revisione:number;fasce:Fascia[]}
const oggiRoma=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date())
type Prezzi={condizioni:Parameters<typeof verificaFasce>[3];listini:{anno:number;prezzo:number;um:string}[];generali:{sconto_riga:number}|null}
const errorText=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
export default function Particolarita(props:Props){
 const [client,setClient]=useState<LookupItem>(),[article,setArticle]=useState<LookupItem>(),[lock,setLock]=useState(false)
 const ref=useRef<HTMLInputElement>(null)
 const giorno=oggiRoma()
 const {mandante,request,bloccaNavigazione}=props
 useEffect(()=>{bloccaNavigazione(lock);return()=>bloccaNavigazione(false)},[lock,bloccaNavigazione])
 return <section data-seg-cliente={client?.code} className="space-y-4">
  <div className="ap-page-heading"><div><h1>Particolarità prezzo e sconto</h1><p>Seleziona un cliente per vedere le sue particolarità. Puoi aprire un codice in elenco o cercare un altro articolo.</p></div></div>
  <div className="ap-panel ap-work">
  <OrderLookup label="Cliente" placeholder="Codice o parte della ragione sociale" selected={client&&client.code+' · '+client.name} inputRef={ref} disabled={lock} search={cercaClienti(request,mandante)} select={c=>{setClient(c);setArticle(undefined)}}/>
  {article?<div className="ap-doc"><div><small className="ap-muted block">Articolo selezionato</small><strong>{article.code} · {article.name}</strong></div>
   <button type="button" className="ap-secondary" disabled={lock} onClick={()=>setArticle(undefined)}>Torna all’elenco</button></div>:<ArticleLookup key={client?.id} request={request} mandante={mandante} disabled={!client||lock} select={setArticle}/>}
  {client&&!article&&<CondizioniCliente key={client.id} mandante={mandante} cliente={client.id}
    request={request} giorno={giorno} anno={Number(giorno.slice(0,4))} apri={setArticle}/>}
  {article&&client&&<>
   <Editor coppia={client.name+' · '+article.code} key={client.id+article.id} {...props} bloccaNavigazione={setLock} url={'/api/scaglioni?'+new URLSearchParams({mandante,cliente:client.id,articolo:article.id})}/></>}
  </div>
 </section>
}
function Editor({url,scrivi,bloccaNavigazione,request,coppia}:Props&{url:string;coppia:string}){
 const [original,base]=useState<Data>(),[rows,set]=useState<Row[]>([]),[busy,wait]=useState(false),[err,error]=useState(''),[msg,message]=useState(''),[dirty,change]=useState(false)
 const [prices,price]=useState<Prezzi>(),[qty,probe]=useState('1'),[anno,pick]=useState<number>()
 const addRef=useRef<HTMLInputElement>(null)
 const list=prices?.listini.find(l=>l.anno===anno)??prices?.listini[0],um=list?.um??'unità',sconto=prices?.generali?.sconto_riga??0
 const giorno=oggiRoma(),annoCorrente=Number(giorno.slice(0,4))
 const attuale=prices?.listini.find(l=>l.anno===annoCorrente)
 const {fasce,errori,ok:complete}=valuta(rows)
 const problemi=verificaFasce(complete?fasce:[],attuale?.prezzo,sconto,prices?.condizioni??[],giorno,original?.fasce)
 const ok=complete&&!problemi.size
 const match=ok&&quantitaValida(qty)?applicata(fasce,num(qty)):undefined
 function reset(d:Data){base(d);set(d.fasce.map(r=>({...r,soglia:fmt(r.soglia),valore:fmt(r.valore)})));change(false);error('');message('')}
 useEffect(()=>{
  let alive=true
  void request<Data&Prezzi>(url.replace('/scaglioni?','/listini-articolo?')).then(r=>{if(alive){price(r);pick(annoCorrente);reset(r)}}).catch(e=>{if(alive)error(errorText(e))})
  return()=>{alive=false}
 },[request,url,annoCorrente])
 useEffect(()=>{
  bloccaNavigazione(dirty||busy)
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
  if(dirty)window.addEventListener('beforeunload',warn)
  return()=>{bloccaNavigazione(false);window.removeEventListener('beforeunload',warn)}
 },[dirty,busy,bloccaNavigazione])
 useUscita(dirty?{nome:'Particolarità · '+coppia,occupato:busy,salva:esci=>void save(esci)}:null)
 function update(next:Row[]){set(next);change(true);message('');error('')}
 function edit(i:number,values:Partial<Row>){update(rows.map((r,j)=>i===j?{...r,...values}:r))}
 function add(){
  update([...rows,{soglia:'',tipo:rows.at(-1)?.tipo??'netto',valore:''}])
  requestAnimationFrame(()=>addRef.current?.focus())
 }
 async function save(esci?:()=>void){
  if(!original||busy||!scrivi)return
  if(!ok){error('Correggi le fasce evidenziate prima di salvare.');return}
  if(!fasce.length&&!window.confirm('Ritirare tutte le fasce di questo cliente per l’articolo? Il prezzo potrebbe aumentare. L’operazione viene registrata.'))return
  wait(true);error('')
  try{
   reset(await request<Data>(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({fasce,revisione:original.revisione})}))
   message('Condizioni salvate. Le nuove regole valgono al prossimo calcolo.');esci?.()
  }catch(e){error(errorText(e))}finally{wait(false)}
 }
 const actions=original&&scrivi?<div className="ap-actions"><button className="ap-secondary" disabled={busy||rows.length>=30} onClick={add}>+ Aggiungi fascia</button>
 <button className="ap-secondary" disabled={!dirty||busy} onClick={()=>reset(original)}>Annulla</button>
 <button className="ap-primary" disabled={!dirty||busy||!ok} onClick={()=>void save()}>Salva particolarità</button></div>:null
 function netto(r:Fascia){const n=prezzo(r,list?.prezzo,sconto);return n===null?'Listino non disponibile':money(n,3)+' / '+um}
 return <>{actions}{!scrivi&&<small>Sola lettura</small>}
 {err&&<p role="alert" className="ap-error">{err}</p>}{msg&&<p role="status" className="ap-tag ap-tag-green">{msg}</p>}
 {!original?!err&&'Caricamento…':<>
 <div className="ap-doc"><div><b>Fasce per quantità</b>
 <p className="ap-muted">Indica solo la quantità iniziale. La fascia raggiunta vale per tutta la riga.</p></div>
 {list&&<label className="ap-label">Listino per la prova<select value={list.anno} onChange={e=>pick(+e.target.value)}>
 {prices?.listini.map(l=><option key={l.anno} value={l.anno}>{l.anno} · {money(l.prezzo,3)} / {l.um}</option>)}</select></label>}</div>
 {!rows.length&&<p className="ap-muted">Nessuna fascia. Esempio: da 10 pezzi imposta il 15% sul listino, da 50 un prezzo netto di 8,50 €.</p>}
 {attuale&&<p className="ap-muted">Verifica sul listino {annoCorrente} · Netto base {money(prezzo({tipo:'sconto',valore:sconto,soglia:0},attuale.prezzo,0)!,3)} / {attuale.um}. Ogni fascia deve migliorare il prezzo disponibile e la fascia precedente.</p>}
 {rows.map((r,i)=><fieldset key={i} disabled={busy||!scrivi} className="ap-tier">
 <label className="ap-label">Da ({um})<input ref={i===rows.length-1?addRef:undefined} inputMode="decimal" placeholder="Es. 10" maxLength={11} value={r.soglia} onChange={e=>edit(i,{soglia:e.target.value})}/></label>
 <div><small className="ap-muted">Condizione</small><div className="ap-actions">{Object.entries(tipi).map(([v,label])=><button type="button" key={v} className="ap-folder" aria-pressed={r.tipo===v} onClick={()=>{if(r.tipo!==v)edit(i,{tipo:v,valore:''})}}>{label}</button>)}</div></div>
 <label className="ap-label">{r.tipo==='netto'?'Prezzo (€)':'Sconto (%)'}<input inputMode="decimal" placeholder={r.tipo==='netto'?'Es. 8,50':'Es. 15'} maxLength={11} value={r.valore} onChange={e=>edit(i,{valore:e.target.value})}/></label>
 <button type="button" className="ap-secondary" aria-label={'Rimuovi fascia '+(i+1)} onClick={()=>update(rows.filter((_,j)=>i!==j))}>Rimuovi</button>
 {errori[i]&&<small className="ap-warning col-span-full">{errori[i]}</small>}
 {problemi.has(num(r.soglia))&&<small role="alert" className="ap-warning col-span-full">{problemi.get(num(r.soglia))}</small>}</fieldset>)}
 {rows.length>0&&<div className="ap-consent space-y-3">
 <div className="ap-doc"><label className="ap-label">Prova quantità ({um})<input inputMode="decimal" maxLength={11} value={qty} onChange={e=>probe(e.target.value)}/></label>
 <output aria-live="polite">{problemi.size?'Correggi le fasce evidenziate prima della prova.':!ok?'Completa le fasce per vedere il risultato.':!quantitaValida(qty)?'Inserisci una quantità positiva.':match?'Da '+fmt(match.soglia)+' '+um+' · '+netto(match):'Sotto la prima fascia: condizioni ordinarie.'}</output></div>
 {ok&&fasce.map((f,i)=><div className={'ap-doc '+(f===match?'ap-current':'')} key={f.soglia}>
 <strong>Da {fmt(f.soglia)} {fasce[i+1]?'a meno di '+fmt(fasce[i+1].soglia):'in poi'} {um}</strong>
 <span>{tipi[f.tipo]} · {fmt(f.valore)} {f.tipo==='netto'?'€':'%'}</span><b>{netto(f)}</b></div>)}
 </div>}
 <small className="ap-muted">Lo sconto su listino sostituisce quello di riga. L’extra si applica dopo lo sconto base ({fmt(sconto)}%). La prova mostra la sola fascia sul listino selezionato, prima dello sconto di testata. In bozza si applica la fascia solo se più conveniente. Lo sconto manuale ha precedenza.</small>
 {actions}</>}</>
}
