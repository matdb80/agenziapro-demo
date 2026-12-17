import {useEffect,useRef,useState} from 'react'
import {Folder,FolderOpen,Download,Paperclip,Upload} from 'lucide-react'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import {archivia,controlla,size,urlRepo,type Ditta,type Allegato,type RequestApp} from './lib/documenti'
type Doc={id:string;nome:string;inserito:string;byte:number;impronta:string}
type Props={mandante:string;ditte:Ditta[];request:RequestApp;add?:(file:File)=>void;close:()=>void}
const err=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
export function Mandanti({ditte,value,change}:{ditte:Ditta[];value:string[];change:(v:string[])=>void}){
 return <fieldset className="space-y-2"><legend className="font-semibold">Per quali ditte mandanti vale questo file?</legend>
 <div className="ap-actions">{ditte.filter(d=>d.scrivi_clienti).map(d=><label key={d.id} className="ap-folder">
 <input type="checkbox" checked={value.includes(d.id)} onChange={e=>change(e.target.checked?[...value,d.id]:value.filter(x=>x!==d.id))}/> {d.nome}
 </label>)}</div></fieldset>
}
export default function Repository({mandante,ditte,request,add,close}:Props){
 const [folder,pick]=useState(mandante),[term,search]=useState(''),[offset,move]=useState(0)
 const [page,show]=useState<{dati:Doc[];altre:boolean}>(),[tick,refresh]=useState(0)
 const [files,choose]=useState<File[]>([]),[ids,assign]=useState<string[]>([]),[upload,display]=useState(false)
 const [busy,wait]=useState(false),[error,fail]=useState(''),[msg,message]=useState('')
 const input=useRef<HTMLInputElement>(null)
 const url=urlRepo(folder)
 const active=ditte.find(d=>d.id===folder)
 useEffect(()=>{
  let live=true
  const timer=window.setTimeout(()=>{void request<{dati:Doc[];altre:boolean}>(url+'&q='+encodeURIComponent(term.trim())+'&offset='+offset)
   .then(r=>{if(live)show(r)}).catch(e=>{if(live)fail(err(e))})},160)
  return()=>{live=false;window.clearTimeout(timer)}
 },[url,term,offset,tick,request])
 function reset(next=0){move(next);show(undefined);refresh(n=>n+1);fail('');message('')}
 async function apri(doc:Doc,allega:boolean){
  if(busy)return
  wait(true);fail('');message('')
  try{
   const r=await request<Allegato>(url+'&id='+doc.id)
   const file=new File([Uint8Array.from(atob(r.content),s=>s.charCodeAt(0))],r.filename,{type:'application/octet-stream'})
   if(allega&&add&&folder===mandante){add(file);message('Allegato: '+file.name)}
   else{
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click()
    window.setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   }
  }catch(e){fail(err(e))}finally{wait(false)}
 }
 async function carica(){
  if(!ids.length||!files.length||busy)return
  wait(true);fail('')
  try{
   const result=await archivia(files.map(file=>({file,mandanti:ids})),request,folder)
   display(false);choose([]);pick(ids.includes(folder)?folder:ids[0]);search('');reset();message(result)
  }catch(e){fail(err(e))}finally{wait(false)}
 }
 const commands=<div className="ap-actions">{active?.scrivi_clienti&&<button type="button" className="ap-primary" disabled={busy} onClick={()=>{display(!upload);assign([folder]);choose([]);fail('');message('')}}>
 <Upload size={16}/> {upload?'Annulla caricamento':'Carica documenti'}</button>}
 {upload&&<button type="button" className="ap-primary" disabled={busy||!files.length||!ids.length} onClick={()=>void carica()}>Salva nel repository</button>}
 <button type="button" disabled={busy} className="ap-secondary" onClick={close}>Chiudi</button></div>
 return <Dialog open onOpenChange={v=>{if(!v&&!busy)close()}}><DialogContent className="ap-dialog ap-dialog-wide" onOpenAutoFocus={e=>{e.preventDefault();input.current?.focus()}}>
 <DialogTitle>Repository documenti</DialogTitle>
 <DialogDescription>Brochure, listini e cataloghi · Ogni documento può appartenere a più mandanti.</DialogDescription>
 {commands}
 <fieldset className="space-y-3 min-w-0" disabled={busy}>
 {upload?<><label className="ap-label">Scegli PDF o Excel · massimo 8 file, 10 MB in totale
 <input type="file" multiple accept=".pdf,.xls,.xlsx" onChange={e=>{const list=Array.from(e.target.files??[]);try{controlla(list);choose(list);fail('')}catch(ex){choose([]);fail(err(ex))}}}/></label>
 {files.map((f,i)=><p key={i}>{f.name} · {size(f.size)}</p>)}
 <Mandanti ditte={ditte} value={ids} change={assign}/></>:<>
 <div className="ap-actions">{ditte.map(d=><button type="button" key={d.id} aria-pressed={folder===d.id} className="ap-folder" onClick={()=>{pick(d.id);search('');reset()}}>
 {folder===d.id?<FolderOpen size={18}/>:<Folder size={18}/>} {d.nome}</button>)}</div>
 <label className="ap-label">Cerca in {active?.nome}<input data-f2="focus" ref={input} type="search" placeholder="Nome del documento" maxLength={160} value={term} onChange={e=>{search(e.target.value);reset()}}/></label>
 {add&&folder!==mandante&&<p className="ap-muted">Per allegare un documento, scegli la cartella della mandante attiva.</p>}
 {!page?!error&&'Ricerca in corso…':!page.dati.length?<p>Nessun documento trovato in questa cartella.</p>:page.dati.map(d=><div className="ap-doc" key={d.id}>
 <div><strong>{d.nome}</strong><small className="block ap-muted">{size(d.byte)} · {new Date(d.inserito).toLocaleDateString('it-IT')} · {d.impronta.slice(0,8)}</small></div>
 <div className="ap-actions"><button type="button" className="ap-secondary" onClick={()=>void apri(d,false)}><Download size={15}/> Scarica</button>
 {add&&folder===mandante&&<button type="button" className="ap-primary" onClick={()=>void apri(d,true)}><Paperclip size={15}/> Allega</button>}</div></div>)}
 {!!(offset||page?.altre)&&<div className="ap-actions"><button type="button" className="ap-secondary" disabled={!offset} onClick={()=>reset(offset-25)}>Precedente</button>
 <button type="button" className="ap-secondary" disabled={!page?.altre} onClick={()=>reset(offset+25)}>Successiva</button></div>}
 </>}
 </fieldset>
 {error&&<p className="ap-error" role="alert">{error}</p>}
 <p role="status">{busy?'Operazione in corso…':msg}</p>
 {commands}
 </DialogContent></Dialog>
}
