import {useEffect,useState} from 'react'
import {ExternalLink,Pencil,Plus,Star,Trash2} from 'lucide-react'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import './preferiti.css'

type Link={id:string;nome:string;url:string;revisione:number}
type Props={request:<T>(path:string,init?:RequestInit)=>Promise<T>}
const path='/api/preferiti'
const messaggio=(e:unknown)=>e instanceof Error?e.message:'Preferiti non disponibili.'

export default function Preferiti({request}:Props){
 const [links,setLinks]=useState<Link[]>()
 const [edit,setEdit]=useState<Link>()
 const [error,setError]=useState(''),[busy,setBusy]=useState(false)
 useEffect(()=>{
  let live=true
  void request<{dati:Link[]}>(path).then(r=>{if(live)setLinks(r.dati)}).catch(e=>{if(live)setError(messaggio(e))})
  return()=>{live=false}
 },[request])
 function apri(link?:Link){
  setError('')
  setEdit(link??{id:'',url:'',nome:'',revisione:0})
 }
 async function salva(link:Link,elimina=false){
  if(busy||!links)return
  if(elimina&&!window.confirm('Rimuovere “'+link.nome+'” dai preferiti?'))return
  const {id,nome,url,revisione}=link
  const dati=elimina?{id,revisione,elimina:true}:id?link:{nome,url}
  setBusy(true);setError('')
  try{
   const r=await request<Link>(path,{method:id?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(dati)})
   setLinks(elimina?links.filter(l=>l.id!==id):id?links.map(l=>l.id===id?r:l):[r,...links])
   setEdit(undefined)
  }catch(e){setError(messaggio(e))}finally{setBusy(false)}
 }
 return <section className="ap-panel ap-preferiti" aria-label="I miei link preferiti">
  <div className="ap-panel-head">
   <h2><Star size={18}/> I miei link preferiti</h2>
   <button className="ap-text-btn" disabled={busy||!links} data-tooltip="Aggiungi un sito ai preferiti" onClick={()=>apri()}><Plus size={16}/> Aggiungi link</button>
  </div>
  {!edit&&error&&<p className="ap-error" role="alert">{error}</p>}
  {links?.length?<ul>{links.map(l=><li key={l.id}>
   <a href={l.url} target="_blank" rel="noopener noreferrer" data-tooltip={'Apri in una nuova scheda · '+(l.url.length>150?l.url.slice(0,147)+'…':l.url)}><ExternalLink size={15}/><span>{l.nome}</span></a>
   <button aria-label={'Modifica '+l.nome} data-tooltip="Modifica nome o indirizzo del preferito" disabled={busy} onClick={()=>apri(l)}><Pencil size={15}/></button>
   <button aria-label={'Elimina '+l.nome} data-tooltip="Rimuovi dai preferiti" disabled={busy} onClick={()=>void salva(l,true)}><Trash2 size={15}/></button>
  </li>)}</ul>:null}
  <Dialog open={!!edit} onOpenChange={v=>{if(!v&&!busy){setEdit(undefined);setError('')}}}>
   {edit&&<DialogContent className="ap-dialog">
    <DialogTitle>{edit.id?'Modifica preferito':'Aggiungi link'}</DialogTitle>
    <DialogDescription>Incolla l’indirizzo del sito. Se lasci il nome vuoto, vedrai il dominio.</DialogDescription>
    <form className="space-y-4" onSubmit={e=>{e.preventDefault();void salva(edit)}}>
     <label className="ap-label">Indirizzo web<input required inputMode="url" autoCapitalize="none" spellCheck={false} autoComplete="off" disabled={busy} placeholder="https://…" maxLength={4096} value={edit.url} onChange={e=>setEdit({...edit,url:e.target.value})}/></label>
     <label className="ap-label">Nome facoltativo<input disabled={busy} maxLength={100} value={edit.nome} onChange={e=>setEdit({...edit,nome:e.target.value})}/></label>
     {error&&<p className="ap-error" role="alert">{error}</p>}
     <div className="ap-actions">
      <button className="ap-primary" disabled={busy||!edit.url.trim()}>Salva</button>
      <button type="button" className="ap-secondary" disabled={busy} onClick={()=>{setEdit(undefined);setError('')}}>Annulla</button>
     </div>
    </form>
   </DialogContent>}
  </Dialog>
 </section>
}
