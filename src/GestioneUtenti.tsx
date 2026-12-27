import {useEffect,useState,type FormEvent} from 'react'
import {UserPlus,Settings2,ShieldCheck} from 'lucide-react'
import {Dialog,DialogContent,DialogDescription,DialogTitle} from './components/ui/dialog'
import {profili,amministratore,dipendenze,diritti,privilegi,type Profilo,type Privilegio,type Utente} from './lib/utenti'
import type {Mandante} from './lib/mandanti'
import './utenti.css'
type Props={mandanti:Mandante[];request:<T>(path:string,init?:RequestInit)=>Promise<T>}
const path='/api/utenti'
const errore=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita'
const nuovo:Utente={id:'',versione:0,nome:'',email:'',attivo:true,profilo:'agente',accessi:{},io:false,modificabile:true,attesa:false}

export default function GestioneUtenti({mandanti,request}:Props){
 const [utenti,elenco]=useState<Utente[]>(),[edit,apri]=useState<Utente>()
 const [error,avvisa]=useState(''),[msg,info]=useState(''),[busy,attendi]=useState(false),[tick,aggiorna]=useState(0)
 const io=utenti?.find(u=>u.io)
 useEffect(()=>{
  let live=true
  void request<{dati:Utente[]}>(path).then(r=>{if(live)elenco(r.dati)}).catch(e=>{if(live){elenco(undefined);avvisa(errore(e))}})
  return ()=>{live=false}
 },[request,tick])
 function modifica(u?:Utente){apri(u);avvisa('');info('')}
 function assegna(m:string,ps:Privilegio[]){
  if(!edit)return
  const accessi={...edit.accessi}
  if(ps.length)accessi[m]=ps
  else delete accessi[m]
  apri({...edit,accessi})
 }
 function permesso(id:string,p:Privilegio,abilita:boolean){
  const correnti=edit?.accessi[id]??[]
  assegna(id,abilita?[...new Set([...correnti,...dipendenze[p],p])]:correnti.filter(v=>v!==p&&!dipendenze[v].includes(p)))
 }
 async function salva(e:FormEvent){
  e.preventDefault()
  if(!edit||busy)return
  const {id,nome,email,profilo,attivo,versione,accessi}=edit
  const prima=utenti?.find(u=>u.id===id)
  const conferme=[]
  if(attivo&&amministratore(profilo)&&(!prima?.attivo||!amministratore(prima.profilo)))conferme.push('Potrà gestire utenti e consultare i promemoria dell’agenzia per le mandanti autorizzate.')
  if(!attivo&&prima?.attivo)conferme.push('L’accesso verrà sospeso immediatamente.')
  if(conferme.length&&!window.confirm('Confermi la modifica per '+nome+' ('+email+')? '+conferme.join(' ')))return
  attendi(true);avvisa('')
  try{
   await request(path,{method:id?'PUT':'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({nome,profilo,attivo,accessi,...(id?{id,versione}:{email:email.trim()})})})
   apri(undefined);elenco(undefined);aggiorna(n=>n+1);info('Profilo di '+nome+' salvato.')
  }catch(e){avvisa(errore(e))}finally{attendi(false)}
 }
 return <section className="ap-users">
  <div className="ap-page-heading"><div><h1>Utenti e permessi</h1><p>Profili e abilitazioni per mandante</p></div>
   <button className="ap-primary" disabled={!io} onClick={()=>modifica(nuovo)}><UserPlus size={17}/> Nuovo utente</button>
  </div>
  {msg&&<p role="status" className="ap-success">{msg}</p>}
  {error&&!edit&&<p className="ap-error" role="alert">{error}</p>}
  {!utenti&&!error&&<p role="status">Caricamento…</p>}
  {utenti&&<div className="ap-panel">{utenti.map(u=><article key={u.id}>
   <div><h2>{u.nome}{u.io?' (tu)':''}</h2><p>{u.email||'Email non disponibile'}</p></div>
   <div><strong>{profili[u.profilo]}</strong>
    <p>{mandanti.filter(m=>u.accessi[m.id]).map(m=>m.nome).join(' · ')||'Nessuna mandante visibile'}</p>
   </div>
   <span className={'ap-tag '+(u.attivo&&!u.attesa?'ap-tag-green':'')}>{!u.attivo?'Sospeso':u.attesa?'In attesa di accesso':'Attivo'}</span>
   {u.modificabile?<button className="ap-secondary" aria-label={'Modifica '+u.nome} onClick={()=>modifica(u)}><Settings2 size={16}/> Modifica</button>
    :<small>{u.io?'Profilo personale':'Permessi non delegabili'}</small>}
  </article>)}</div>}
  <p className="ap-muted mt-3">Puoi modificare solo altri utenti con abilitazioni comprese nelle tue. La sospensione conserva lo storico.</p>
  <Dialog open={!!edit} onOpenChange={v=>{if(!v&&!busy)modifica()}}>
   {edit&&io&&<DialogContent className="ap-dialog ap-userdialog" showCloseButton={!busy} onPointerDownOutside={e=>e.preventDefault()}>
    <DialogTitle>{edit.id?'Modifica utente':'Nuovo utente'}</DialogTitle>
    <DialogDescription>Usa l’indirizzo verificato con cui la persona accede. Il profilo si collega al primo accesso. Nessuna email di invito viene spedita.</DialogDescription>
    <form onSubmit={salva}>
     <fieldset disabled={busy}>
      <div className="ap-userfields">
       <label className="ap-label">Nome e cognome<input required maxLength={120} value={edit.nome} onChange={e=>apri({...edit,nome:e.target.value})}/></label>
       <label className="ap-label">Email di accesso<input type="email" required={!edit.id} maxLength={254} readOnly={!!edit.id} value={edit.email} onChange={e=>apri({...edit,email:e.target.value})}/></label>
       <label className="ap-label">Profilo<select value={edit.profilo} onChange={e=>apri({...edit,profilo:e.target.value as Profilo})}>
        {Object.entries(profili).map(([v,n])=><option key={v} value={v}>{n}</option>)}
       </select></label>
       <label className="ap-uc"><input type="checkbox" checked={edit.attivo} onChange={e=>apri({...edit,attivo:e.target.checked})}/> Accesso attivo</label>
      </div>
      {amministratore(edit.profilo)&&<p className="ap-warning"><ShieldCheck size={16}/> Gestisce utenti e permessi. Può consultare i promemoria dell’agenzia nelle mandanti abilitate.</p>}
      <h3>Mandanti e abilitazioni</h3>
      <p className="ap-muted">Seleziona le mandanti, poi personalizza le abilitazioni. Per i promemoria occorre vedere i clienti e gli articoli o gli ordini interessati.</p>
      {mandanti.map(m=>{
       const possibili=io.accessi[m.id]??[],abilitati=edit.accessi[m.id]
       if(!possibili.length)return null
       const base=possibili.filter(p=>['clienti.leggi','articoli.leggi','ordini.leggi','ordini.bozze',...(edit.profilo.startsWith('backoffice')?['clienti.scrivi']:[])].includes(p)
        &&dipendenze[p].every(d=>possibili.includes(d)))
       return <div key={m.id} className="ap-user-scope">
        <label className="ap-uc"><input type="checkbox" checked={!!abilitati} onChange={e=>assegna(m.id,e.target.checked?(base.length?base:[possibili[0]]):[])}/><strong>{m.nome}</strong></label>
        {abilitati&&<div className="ap-userfields">{diritti.filter(p=>possibili.includes(p)).map(p=>
         <label key={p} className="ap-uc"><input type="checkbox" checked={abilitati.includes(p)} onChange={e=>permesso(m.id,p,e.target.checked)}/>{privilegi[p]}</label>)}</div>}
       </div>
      })}
     </fieldset>
     {edit.attivo&&!Object.keys(edit.accessi).length&&<p className="ap-muted">Per attivare il profilo seleziona almeno una mandante.</p>}
     {error&&<p role="alert" className="ap-error">{error}</p>}
     <div className="ap-actions"><button type="button" className="ap-secondary" disabled={busy} onClick={()=>modifica()}>Annulla</button>
      <button className="ap-primary" disabled={busy||!edit.nome.trim()||(edit.attivo&&!Object.keys(edit.accessi).length)}>{busy?'Salvataggio…':'Salva utente'}</button>
     </div>
    </form>
   </DialogContent>}
  </Dialog>
 </section>
}
