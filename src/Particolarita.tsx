import {useEffect,useRef,useState} from 'react'
import OrderLookup,{type LookupItem} from './components/OrderLookup'
import ArticleLookup from './components/ArticleLookup'
type Props={mandante:string;request:<T>(path:string,init?:RequestInit)=>Promise<T>;bloccaNavigazione:(v:boolean)=>void;scrivi:boolean}
type Data={revisione:number;fasce:{soglia:number;tipo:string;valore:number}[]}
type Row={soglia:string;tipo:string;valore:string}
const num=(v:string)=>Number(v.trim().replace(',','.'))
const fmt=(n:number)=>String(n).replace('.',',')
const errorText=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
export default function Particolarita(props:Props){
 const [client,setClient]=useState<LookupItem>(),[article,setArticle]=useState<LookupItem>(),[lock,setLock]=useState(false)
 const ref=useRef<HTMLInputElement>(null)
 const {mandante,request,bloccaNavigazione}=props
 useEffect(()=>{bloccaNavigazione(lock);return()=>bloccaNavigazione(false)},[lock,bloccaNavigazione])
 return <section className="space-y-4">
  <div className="ap-page-heading"><div><h1>Particolarità prezzo e sconto</h1><p>Seleziona un cliente e un articolo del mandante attivo.</p></div></div>
  <div className="ap-panel ap-work">
  <OrderLookup label="Cliente" placeholder="Codice o ragione sociale" selected={client&&client.code+' · '+client.name} inputRef={ref} disabled={lock} search={async s=>(await request<{dati:{id:string;codice_cliente:string;ragione_sociale:string;attivo:boolean}[]}>('/api/clienti?'+new URLSearchParams({mandante,q:s}))).dati.filter(c=>c.attivo).map(c=>({id:c.id,code:c.codice_cliente,name:c.ragione_sociale}))} select={c=>{setClient(c);setArticle(undefined)}}/>
  <ArticleLookup key={client?.id} request={request} mandante={mandante} disabled={!client||lock} select={setArticle}/>
  {article&&client&&<><strong>{client.name} → {article.code} · {article.name}</strong>
   <Editor key={client.id+article.id} {...props} bloccaNavigazione={setLock} url={'/api/scaglioni?'+new URLSearchParams({mandante,cliente:client.id,articolo:article.id})}/></>}
  </div>
 </section>
}
function Editor({url,scrivi,bloccaNavigazione,request}:Props&{url:string}){
 const [original,base]=useState<Data>(),[rows,set]=useState<Row[]>([]),[busy,wait]=useState(false),[err,error]=useState(''),[msg,message]=useState(''),[dirty,change]=useState(false)
 function reset(d:Data){base(d);set(d.fasce.map(r=>({...r,soglia:fmt(r.soglia),valore:fmt(r.valore)})));change(false);error('')}
 useEffect(()=>{let alive=true;void request<Data>(url).then(r=>{if(alive)reset(r)}).catch(e=>{if(alive)error(errorText(e))});return()=>{alive=false}},[request,url])
 useEffect(()=>{bloccaNavigazione(dirty||busy);return()=>bloccaNavigazione(false)},[dirty,busy,bloccaNavigazione])
 function update(next:Row[]){set(next);change(true);message('');error('')}
 function edit(i:number,values:Partial<Row>){update(rows.map((r,j)=>i===j?{...r,...values}:r))}
 async function save(){
  if(!original||busy)return
  const fasce=rows.map(r=>({tipo:r.tipo,soglia:num(r.soglia),valore:num(r.valore)})).sort((a,b)=>a.soglia-b.soglia)
  const valid=(s:string)=>/^\d{1,7}([.,]\d{1,3})?$/.test(s.trim())
  if(rows.some(r=>!valid(r.soglia)||!valid(r.valore)||(r.tipo!=='netto'&&!/^\d{1,2}([.,]\d{1,2})?$/.test(r.valore.trim())))||fasce.some((r,i)=>r.soglia<=0||r.soglia>9999999||r.valore<=0||r.soglia===fasce[i-1]?.soglia)){
    error('Usa soglie positive e distinte. Prezzo positivo fino a 3 decimali, sconto tra 0,01 e 99,99%.');return
  }
  if(!fasce.length&&!window.confirm('Rimuovere tutte le particolarità per questo abbinamento?'))return
  wait(true);error('')
  try{reset(await request<Data>(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({fasce,revisione:original.revisione})}));message('Condizioni salvate. Le nuove regole valgono al prossimo calcolo.')}catch(e){error(errorText(e))}finally{wait(false)}
 }
 return <><p className="ap-muted">Per tutta la riga vale la soglia più alta raggiunta. Sotto la prima valgono le condizioni ordinarie. Lo sconto su listino sostituisce quello di riga; l’extra si applica dopo lo sconto base. Le fasce non si sommano alle promozioni. Lo sconto manuale ha precedenza.</p>
 {err&&<p role="alert" className="ap-error">{err}</p>}{msg&&<p role="status">{msg}</p>}
 {!original?!err&&'Caricamento…':<>{!rows.length&&<p>Nessuna fascia impostata.</p>}
 {rows.map((r,i)=><fieldset key={i} disabled={busy||!scrivi} className="ap-tiers">
 <label className="ap-label">Da quantità inclusa<input inputMode="decimal" value={r.soglia} onChange={e=>edit(i,{soglia:e.target.value})}/></label>
 <label className="ap-label">Condizione<select value={r.tipo} onChange={e=>edit(i,{tipo:e.target.value,valore:''})}><option value="netto">Prezzo netto unitario</option><option value="sconto">Sconto sul listino</option><option value="extra">Sconto extra sul netto base</option></select></label>
 <label className="ap-label">{r.tipo==='netto'?'Prezzo (€)':'Sconto (%)'}<input inputMode="decimal" value={r.valore} onChange={e=>edit(i,{valore:e.target.value})}/></label>
 <button className="ap-secondary" onClick={()=>update(rows.filter((_,j)=>i!==j))}>Rimuovi</button></fieldset>)}
 {scrivi?<div className="ap-actions"><button className="ap-secondary" disabled={busy||rows.length>=30} onClick={()=>update([...rows,{soglia:'',tipo:'netto',valore:''}])}>+ Aggiungi fascia</button>
 <button className="ap-secondary" disabled={!dirty||busy} onClick={()=>reset(original)}>Annulla</button>
 <button className="ap-primary" disabled={!dirty||busy} onClick={()=>void save()}>Salva particolarità</button></div>:<small>Sola lettura</small>}</>}</>
}
