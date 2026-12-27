import {Promemoria} from './Promemoria'
import {useUscita} from './lib/uscita'
import {ArticleCard} from './components/ArticleCard'
import {ArticlePrices} from './components/CommercialLookup'
import {MapPinned} from 'lucide-react'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import {z} from 'zod'
import {tipiPorto,type Contatto,type Porto,type Modalita} from './lib/anagrafiche'
import Pagamenti from './Pagamenti'
import {Registro} from './Email'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { campiCliente, vuotoCliente, schemaCliente, type Cliente, type DatiCliente } from './lib/anagrafiche'

type Summary = {id:string;codice_cliente:string;ragione_sociale:string;citta:string;attivo:boolean}
type Corrispondenza=Summary&{mandante:string;locale:boolean;indirizzo:string}
type Articolo = {id:string;codice:string;descrizione:string;famiglia:string|null}
type Props = {
  iniziale?:string;chiudi?:()=>void;mandante:string; commerciale?:boolean; tipo:'clienti'|'articoli'; scrivi:boolean
  request:<T>(path:string,init?:RequestInit)=>Promise<T>; bloccaNavigazione:(locked:boolean)=>void
}
const btn='rounded bg-slate-700 px-4 py-2 text-white disabled:opacity-40'
const secondary='rounded border border-slate-300 px-3 py-2 disabled:opacity-40'
export default function Anagrafiche({iniziale,chiudi,mandante,commerciale,tipo,scrivi,request,bloccaNavigazione}:Props){
  const [articolo,scheda]=useState<Articolo>()
  const riga=useRef<HTMLTableRowElement>(null)
  const searchRef=useRef<HTMLInputElement>(null)
  const sequence=useRef(0)
  const [query,setQuery]=useState('')
  const [lastQuery,setLastQuery]=useState('')
  const [rows,setRows]=useState<(Summary|Articolo)[]>([])
  const [busy,setBusy]=useState(false)
  const [loaded,setLoaded]=useState(false)
  const [error,setError]=useState('')
  const [message,setMessage]=useState('')
  const [offset,setOffset]=useState(0)
  const [more,setMore]=useState(false)
  const [editing,setEditing]=useState<{id:string|null;revisione:number|null;dati:DatiCliente}|null>(null)
  useEffect(()=>{
    bloccaNavigazione(busy||!!editing)
    return ()=>bloccaNavigazione(false)
  },[busy,editing,bloccaNavigazione])
  useEffect(()=>{
    if(!editing||!scrivi)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[editing,scrivi])
  const endpoint='/api/'+tipo
  const url=(id='')=>endpoint+(id?'/'+encodeURIComponent(id):'')+'?mandante='+encodeURIComponent(mandante)
  const showError=(e:unknown)=>setError(e instanceof Error?e.message:'Operazione non riuscita')
  useEffect(()=>{
    if(tipo!=='clienti')return
    let active=true
    const seq=++sequence.current
    if(iniziale){
      void request<Cliente>('/api/clienti/'+encodeURIComponent(iniziale)+'?mandante='+encodeURIComponent(mandante))
       .then(({id,revisione,...dati})=>{if(active)setEditing({id,revisione,dati:{...dati,sopra_euro:dati.sopra_euro?.replace('.',',')??''}})})
       .catch(()=>{if(active)setError('Scheda non disponibile.')})
      return()=>{active=false}
    }
    void request<{dati:Summary[];altre:boolean}>('/api/clienti?mandante='+encodeURIComponent(mandante))
      .then(result=>{if(active&&seq===sequence.current){setRows(result.dati);setMore(result.altre);setLoaded(true)}})
      .catch(e=>{if(active&&seq===sequence.current)setError(e instanceof Error?e.message:'Ricerca non disponibile')})
    return()=>{active=false}
  },[mandante,tipo,request,iniziale])
  async function search(q=query,next=0){
    if(busy&&editing===null)return
    const seq=++sequence.current
    setBusy(true);setError('');setRows([]);setLoaded(false)
    try{
      const result=await request<{dati:(Summary|Articolo)[];altre:boolean}>(url()+'&q='+encodeURIComponent(q)+'&offset='+next)
      if(seq!==sequence.current)return
      setRows(result.dati);setMore(result.altre);setOffset(next);setLastQuery(q);setLoaded(true)
    }catch(e){showError(e)}finally{setBusy(false)}
  }
  async function open(id:string){
    setBusy(true);setError('');setMessage('')
    try{
      const {id:identifier,revisione,...dati}=await request<Cliente>(url(id))
      setEditing({id:identifier,revisione,dati:{...dati,sopra_euro:dati.sopra_euro?.replace('.',',')??''}})
    }catch(e){showError(e)}finally{setBusy(false)}
  }
  const [modalita,setModalita]=useState<Modalita[]>([])
  const [gestione,setGestione]=useState(false)
  const [erroreElenco,setErroreElenco]=useState(false)
  const clienteAperto=!!editing
  useEffect(()=>{
    if(!clienteAperto||gestione)return
    let attivo=true
    void request<{dati:Modalita[]}>('/api/pagamenti?mandante='+encodeURIComponent(mandante))
      .then(r=>{if(attivo){setModalita(r.dati);setErroreElenco(false)}})
      .catch(()=>{if(attivo)setErroreElenco(true)})
    return ()=>{attivo=false}
  },[clienteAperto,gestione,request,mandante])
  function pagamento(v:string){
    setEditing(prev=>prev&&({...prev,dati:{...prev.dati,pagamento:v}}))
  }
  const disponibili=modalita.filter(x=>x.attiva)
  const [book,showBook]=useState<Contatto[]|null>(null)
  const [bookError,invalid]=useState('')
  function rubrica(add:boolean){
    if(!editing)return
    invalid('')
    showBook(add?[...editing.dati.email_referenti,{nome:'',email:''}]:editing.dati.email_referenti)
  }
  function applyContacts(){
    if(!book||!editing||!scrivi)return
    const list=book.map(r=>({nome:r.nome.trim(),email:r.email.trim()}))
    if(list.some(r=>!z.email().safeParse(r.email).success)){invalid('Completa le email dei referenti o rimuovi le righe vuote.');return}
    const emails=[editing.dati.email.trim(),...list.map(r=>r.email)].filter(Boolean).map(e=>e.toLowerCase())
    if(new Set(emails).size!==emails.length){invalid('Indirizzo duplicato tra email principale e referenti.');return}
    setEditing({...editing,dati:{...editing.dati,email_referenti:list}});showBook(null);setError('')
  }
  const controls=<div className="ap-actions">
    {scrivi&&<button type="button" className="ap-primary" onClick={applyContacts}>Applica alla scheda</button>}
    <button type="button" className="ap-secondary" onClick={()=>showBook(null)}>{scrivi?'Annulla':'Chiudi'}</button>
  </div>
  useUscita(editing&&scrivi?{nome:editing.dati.ragione_sociale.trim()?'Cliente · '+editing.dati.ragione_sociale:'Nuovo cliente',occupato:busy,salva:esci=>void save(undefined,esci)}:null)
  const [matches,showMatches]=useState<Corrispondenza[]>([])
  async function save(e?:FormEvent,esci?:()=>void,collega?:string){
    e?.preventDefault();if(!editing||busy||!scrivi)return
    if(!editing.dati.ragione_sociale.trim()||!editing.dati.partita_iva.trim()){setError('Ragione sociale e partita IVA sono obbligatorie.');return}
    const result=schemaCliente.safeParse(editing.dati)
    if(!result.success){setError(result.error.issues.find(i=>i.path[0]==='sopra_euro'||i.message.startsWith('Indirizzo duplicato'))?.message??'Verifica ragione sociale, partita IVA, email e lunghezza dei campi.');return}
    setBusy(true);setError('');setMessage('')
    try{
      if(!editing.id&&!collega){
        const {corrispondenze}=await request<{corrispondenze:Corrispondenza[]}>(url(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dati:result.data,revisione:null,verificaIva:true})})
        if(corrispondenze.length){showMatches(corrispondenze);return}
      }
      const saved=await request<{id:string;codice_cliente:string}>(url(editing.id??''),{method:editing.id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({dati:result.data,revisione:editing.revisione,collega})})
      setEditing(null);setMessage('Cliente '+saved.codice_cliente+' salvato.');setQuery(saved.codice_cliente)
      if(esci){esci();return}
      await search(saved.codice_cliente)
    }catch(e){showError(e)}finally{setBusy(false)}
  }
  const address=editing?.dati
  const destination=address&&address.indirizzo.trim()&&(address.citta.trim()||address.cap.trim())
    ?[address.indirizzo,address.cap,address.citta,address.provincia].map(x=>x.trim()).filter(Boolean).join(', '):''
  const actions=editing&&<div className="flex flex-wrap gap-2">{scrivi&&<button disabled={busy} className={btn}>Salva cliente</button>}<button type="button" disabled={busy} onClick={()=>{if(chiudi)chiudi();else{setEditing(null);setError('')}}} className={secondary}>{scrivi?'Annulla senza salvare':'Chiudi scheda'}</button>{editing.id&&scrivi&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Ricaricare la scheda perdendo le modifiche non salvate?'))void open(editing.id!)}} className={secondary}>Ricarica scheda</button>}</div>
  const pager=loaded&&<div className="flex gap-2"><button className={secondary} disabled={busy||!offset} onClick={()=>void search(lastQuery,Math.max(0,offset-50))}>Precedente</button><button className={secondary} disabled={busy||!more} onClick={()=>void search(lastQuery,offset+50)}>Successiva</button></div>
  const buttons=<><button type="button" data-f2="search" disabled={busy} className={btn} onClick={()=>{if(!document.activeElement?.closest('form'))searchRef.current?.focus();void search()}}>Cerca · F2</button>
        {tipo==='clienti'&&scrivi&&<button type="button" disabled={busy} className={secondary} onClick={()=>{setEditing({id:null,revisione:null,dati:vuotoCliente()});setError('');setMessage('')}}>+ Nuovo cliente</button>}
        {tipo==='clienti'&&<button type="button" className={secondary} disabled={busy} onClick={()=>setGestione(true)}>Modalità di pagamento</button>}</>
  if(iniziale&&!editing)return <p role="status">{error||'Caricamento scheda…'}</p>
  return <section data-seg-cliente={editing?.dati.codice_cliente} className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
    <h2 className="text-xl font-semibold">{tipo==='clienti'?'Anagrafica clienti':'Catalogo articoli'}</h2>
    <p className="text-sm text-slate-600">{tipo==='clienti'?'Schede legate al mandante selezionato.':'Cerca per codice, descrizione o famiglia. Seleziona un articolo per aprirne la scheda.'}</p>
    {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
    {message&&<p role="status" className="rounded bg-green-50 p-3 text-green-800">{message}</p>}
    {gestione&&<Pagamenti mandante={mandante} scrivi={scrivi} request={request} elenco={modalita} aggiorna={setModalita} chiudi={()=>setGestione(false)} scegli={editing&&scrivi?pagamento:undefined}/>}
    <Dialog open={matches.length>0} onOpenChange={v=>{if(!v)showMatches([])}}>
      <DialogContent className="ap-dialog">
        <DialogTitle>Partita IVA già registrata</DialogTitle>
        <DialogDescription>Seleziona l’azienda da collegare. Codici e condizioni restano separati per mandante. Per una sede distinta indica il nuovo indirizzo.</DialogDescription>
        {matches.map(c=><div key={c.id} className="space-y-2">
          <strong>{c.mandante} · {c.codice_cliente} · {c.ragione_sociale}{!c.attivo&&' (inattivo)'}</strong>
          <p>{c.indirizzo} {c.citta}</p>
          <div className="ap-actions">
            {c.locale&&<button className="ap-secondary" onClick={()=>{if(window.confirm('Abbandonare i dati appena inseriti e aprire la scheda esistente?')){showMatches([]);void open(c.id)}}}>Apri scheda esistente</button>}
            <button className="ap-primary" onClick={()=>{showMatches([]);void save(undefined,undefined,c.id)}}>{c.locale?'Collega nuova sede':'Collega e salva per questa mandante'}</button>
          </div>
        </div>)}
        <button className="ap-secondary" onClick={()=>showMatches([])}>Torna ai dati inseriti</button>
      </DialogContent>
    </Dialog>
    {editing?<form onSubmit={save} className="space-y-4">
      <h3 className="font-semibold">{editing.id?'Scheda cliente':'Nuovo cliente'}</h3>
      {actions}
      <p className="text-sm text-slate-600">* Ragione sociale e partita IVA sono obbligatorie. Il codice cliente è automatico e non modificabile.</p>
      {editing.id&&<details className="ap-mail-entry" key={editing.id}><summary>Email inviate</summary><Registro request={request} mandante={mandante} cliente={editing.id}/></details>}
      <Dialog open={book!==null} onOpenChange={v=>{if(!v)showBook(null)}}>
        <DialogContent className="ap-dialog" onOpenAutoFocus={e=>{e.preventDefault();document.querySelector<HTMLInputElement>('[data-last-contact]')?.focus()}}>
          <DialogTitle>Referenti email</DialogTitle>
          <DialogDescription>{editing.dati.ragione_sociale||'Nuovo cliente'}{scrivi?' · Applica le modifiche, poi premi “Salva cliente” nella scheda.':''}</DialogDescription>
          {controls}
          {book?.map((r,i)=><div key={i} className="flex flex-wrap gap-2 items-end rounded border p-3">
            <label className="ap-label flex-1 min-w-[145px]">Nome referente {i+1}
              <input readOnly={!scrivi} data-last-contact={i===book.length-1?'true':undefined} value={r.nome} maxLength={120} placeholder="Nome o ufficio" onChange={e=>showBook(book.map((v,j)=>j===i?{...v,nome:e.target.value}:v))}/>
            </label>
            <label className="ap-label flex-1 min-w-[190px]">Email referente {i+1}
              <input readOnly={!scrivi} required type="email" maxLength={254} value={r.email} onChange={e=>showBook(book.map((v,j)=>j===i?{...v,email:e.target.value}:v))}/>
            </label>
            {scrivi&&<button type="button" className="ap-secondary" aria-label={'Rimuovi referente '+(i+1)} onClick={()=>showBook(book.filter((_,j)=>i!==j))}>Rimuovi</button>}
          </div>)}
          {scrivi&&book&&book.length<20&&<button className="ap-secondary" type="button" onClick={()=>showBook([...book,{nome:'',email:''}])}>+ Aggiungi referente email</button>}
          {bookError&&<p role="alert" className="ap-error">{bookError}</p>}
          {controls}
        </DialogContent>
      </Dialog>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        {campiCliente.filter(([key])=>key!=='referente'&&key!=='pagamento').map(([key,label,max])=><div key={key} className={key==='note'?'sm:col-span-2':''}><label className={'text-sm '+(key==='note'?'sm:col-span-2':'')}>
          {label}{(key==='partita_iva'||key==='ragione_sociale')?' *':''}
          {key==='note'?<textarea disabled={!scrivi} rows={3} maxLength={max} className="mt-1 w-full rounded border p-2" value={editing.dati[key]} onChange={e=>setEditing({...editing,dati:{...editing.dati,[key]:e.target.value}})}/>:<input disabled={!scrivi} readOnly={key==='codice_cliente'} placeholder={key==='codice_cliente'?'Automatico al salvataggio':undefined} required={key==='partita_iva'||key==='ragione_sociale'} type={key==='email'?'email':'text'} maxLength={max} value={editing.dati[key]} onChange={e=>setEditing({...editing,dati:{...editing.dati,[key]:e.target.value}})} className="mt-1 w-full rounded border p-2"/>}
        </label>
        {key==='indirizzo'&&<div className="ap-actions mt-2">
          {destination?<a className="ap-secondary" target="_blank" rel="noopener noreferrer" aria-label="Mappa · Calcola percorso in Google Maps" data-tooltip="Calcola il percorso in Google Maps" href={'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination})}><MapPinned size={17}/> Mappa</a>
          :<><button type="button" className="ap-secondary" data-tooltip="Inserisci indirizzo e città o CAP per aprire la mappa" disabled><MapPinned size={17}/> Mappa</button><small>Inserisci indirizzo e città o CAP.</small></>}
        </div>}
        {key==='email'&&<div className="ap-actions mt-2">
          {scrivi&&<button className={secondary} type="button" disabled={editing.dati.email_referenti.length>=20} onClick={()=>rubrica(true)}>+ Aggiungi referente email</button>}
          {!!editing.dati.email_referenti.length&&<button className={secondary} type="button" onClick={()=>rubrica(false)}>Visualizza referenti email ({editing.dati.email_referenti.length})</button>}
        </div>}</div>)}
        <label className="flex items-center gap-2"><input disabled={!scrivi} type="checkbox" checked={editing.dati.attivo} onChange={e=>setEditing({...editing,dati:{...editing.dati,attivo:e.target.checked}})}/>Cliente attivo</label>
      </fieldset>
      <fieldset disabled={busy} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
        <legend className="px-2 font-semibold">Condizioni commerciali</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-3">
            <label className="ap-label">Porto
              <select name="porto" disabled={!scrivi} value={editing.dati.porto} onChange={e=>{
                const porto=e.target.value as Porto
                setEditing({...editing,dati:{...editing.dati,porto,sopra_euro:porto==='Franco'?editing.dati.sopra_euro:''}})
              }}>
                <option value="">Non indicato</option>
                {tipiPorto.map(v=><option key={v}>{v}</option>)}
              </select>
            </label>
            {editing.dati.porto==='Franco'&&<div>
              <label className="ap-label">sopra Euro
                <input name="sopra_euro" aria-describedby="soglia-info" placeholder="Es. 250,00" inputMode="decimal" disabled={!scrivi} maxLength={18} value={editing.dati.sopra_euro} onChange={e=>setEditing({...editing,dati:{...editing.dati,sopra_euro:e.target.value}})}/>
              </label>
              <small id="soglia-info">Lascia vuoto per il porto franco senza soglia.</small>
            </div>}
          </div>
          <div className="min-w-0 space-y-3">
            <label className="ap-label">Pagamento
              <select name="pagamento" disabled={!scrivi} value={editing.dati.pagamento} onChange={e=>pagamento(e.target.value)}>
                <option value="">Non indicato</option>
                {editing.dati.pagamento&&!disponibili.some(x=>x.descrizione===editing.dati.pagamento)&&<option value={editing.dati.pagamento}>{editing.dati.pagamento} (già registrato)</option>}
                {disponibili.map(x=><option key={x.id} value={x.descrizione}>{x.descrizione}</option>)}
              </select>
            </label>
            {erroreElenco&&<p role="alert" className="ap-error">Elenco non disponibile. Riapri le modalità per riprovare.</p>}
            <button type="button" className="ap-secondary" onClick={()=>setGestione(true)}>{scrivi?'Gestisci modalità di pagamento':'Modalità di pagamento'}</button>
          </div>
        </div>
      </fieldset>
      {actions}
    </form>:<>
      <form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();void search()}}>
        <label className="min-w-[180px] flex-1 text-sm">{tipo==='clienti'?'Codice, parte della ragione sociale o città':'Codice, descrizione o famiglia'}<input ref={searchRef} value={query} onChange={e=>setQuery(e.target.value)} maxLength={100} readOnly={busy} className="mt-1 w-full rounded border p-2"/></label>
        {buttons}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1}>Cerca</button>
      </form>
      {pager}
      {busy&&<p>Caricamento…</p>}{loaded&&!rows.length&&<p>Nessun risultato.</p>}
      {rows.length>0&&<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{(tipo==='clienti'?['Codice','Ragione sociale','Città','Stato']:['Codice','Descrizione','Famiglia']).map((h,i)=><th key={i} className="p-2">{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id} {...('codice_cliente' in r ? {
        className:'border-t cursor-pointer hover:bg-sky-50 focus-visible:bg-sky-50',
        tabIndex:busy?-1:0, 'aria-label':'Apri cliente '+r.ragione_sociale,
        onClick:()=>{if(!busy)void open(r.id)},
        onKeyDown:(e:React.KeyboardEvent<HTMLTableRowElement>)=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!busy&&!e.repeat)void open(r.id)}
        },
      }:{
        className:'border-t cursor-pointer hover:bg-sky-50 focus-visible:bg-sky-50',
        tabIndex:busy?-1:0,'aria-label':'Apri scheda articolo '+r.codice,
        onClick:(e:React.MouseEvent<HTMLTableRowElement>)=>{if(!busy){riga.current=e.currentTarget;scheda(r)}},
        onKeyDown:(e:React.KeyboardEvent<HTMLTableRowElement>)=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!busy&&!e.repeat){riga.current=e.currentTarget;scheda(r)}}
        },
      })}>{'codice_cliente'in r?<><td className="p-2">{r.codice_cliente}</td><td className="p-2">{r.ragione_sociale}</td><td className="p-2">{r.citta||'—'}</td><td className="p-2">{r.attivo?'Attivo':'Chiuso'}</td></>:<><td className="p-2"><strong className="ap-code-link">{r.codice}</strong><Promemoria origine={{tipo:'articolo',id:r.id}} label={'articolo '+r.codice}/></td><td className="p-2">{r.descrizione}</td><td className="p-2">{r.famiglia||'—'}</td></>}</tr>)}</tbody></table></div>}
      {articolo&&<Dialog open onOpenChange={v=>{if(!v)scheda(undefined)}}>
       <DialogContent className="ap-dialog ap-dialog-wide" onCloseAutoFocus={e=>{e.preventDefault();riga.current?.focus()}}>
        <DialogTitle>Scheda articolo · {articolo.codice}{!commerciale&&<Promemoria origine={{tipo:'articolo',id:articolo.id}} label={'articolo '+articolo.codice}/>}</DialogTitle>
        <DialogDescription>{articolo.descrizione}</DialogDescription>
        {commerciale?<ArticleCard request={request} q={'?mandante='+mandante} cliente="" articolo={articolo.id} chiudi={()=>scheda(undefined)}/>:
          <ArticlePrices request={request} q={'?mandante='+mandante} cliente="" articolo={articolo.id} anno={new Date().getFullYear()}/>}
       </DialogContent>
      </Dialog>}
      {pager}{loaded&&<div className="ap-actions">{buttons}</div>}
    </>}
  </section>
}
