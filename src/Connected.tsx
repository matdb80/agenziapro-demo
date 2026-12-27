import InfoVersione from './components/InfoVersione'
import GestioneUtenti from './GestioneUtenti'
import {amministratore,profili,type Profilo} from './lib/utenti'
import AreaPromemoria from './AreaPromemoria'
import {GestionePromemoria} from './Promemoria'
import Preferiti from './Preferiti'
import {lazy,Suspense} from 'react'
import {BadgePercent,ChartNoAxesCombined} from 'lucide-react'
const Campagne=lazy(()=>import('./Campagne'))
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import {Uscita,type Modifica} from './lib/uscita'
import type {BozzaMail} from './Email'
import RicercaRapida from './components/RicercaRapida'
import Email from './Email'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createAuthClient } from '@neon/auth'
import Anagrafiche from './Anagrafiche'
import OrderEntry from './OrderEntry'
import Particolarita from './Particolarita'
import Dashboard from './Dashboard'
import {Bell,Mail,Tags,LayoutDashboard,ClipboardList,Archive,Users,Package,ShieldCheck,Building2,LogOut,ArrowRight} from 'lucide-react'
import Mandanti from './Mandanti'
import type {Mandante} from './lib/mandanti'
import Archivio from './Archivio'
import agendaLogo from './assets/agenda-originale.webp'
import Segnalazioni from './Segnalazioni'
import './connected.css'
import {istituzionale,type Aspetto} from './lib/aspetto'
import {useStagione} from './temi/useStagione'
import {Copertina,ProfiloAspetto} from './temi/Aspetto'

function AgendaBrand() {
  return <div className="ap-logo">
    <img className="at-marchio" src={agendaLogo} alt="AGENDA · Agenzia di rappresentanze"/>
  </div>
}

const auth = createAuthClient(import.meta.env.VITE_NEON_AUTH_URL as string)
type Identity = { nome:string;profilo:Profilo }

async function get<T>(path:string,init?:RequestInit):Promise<T> {
  const {data,error} = await auth.token()
  if (error || !data?.token) throw new Error('Sessione non disponibile. Accedi nuovamente.')
  const headers=new Headers(init?.headers);headers.set('Authorization',`Bearer ${data.token}`)
  const response = await fetch(path,{...init,headers,cache:'no-store'})
  if (!response.ok) {
    const body=await response.json().catch(()=>({}))
    if(response.status===409&&body.precedente)throw Object.assign(new Error(body.error),{precedente:body.precedente})
    throw Object.assign(new Error(response.status === 401 ? 'Account non abilitato oppure sessione scaduta.' : response.status === 403 ? 'Operazione non autorizzata.' : typeof body.error==='string'?body.error:'Servizio temporaneamente non disponibile.'),{risposta:response.status<500})
  }
  return response.json() as Promise<T>
}
export default function Connected() {
  const [aspetto,applica]=useState<Aspetto>(istituzionale)
  const [pausa,ferma]=useState(false)
  const attuale=useStagione()
  const tema=aspetto.tema==='auto'?attuale:aspetto.tema
  const [identity,setIdentity] = useState<Identity|null>(null)
  const [mandanti,setMandanti] = useState<Mandante[]>([])
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(true)
  const [error,setError] = useState('')
  const [mandante,setMandante] = useState('')
  const [section,setSection]=useState<'home'|'utenti'|'promemoria'|'statistiche'|'ditte'|'archivi'|'clienti'|'articoli'|'bozze'|'fasce'|'email'|'promo'>('home')
  const [bozzaId,setBozzaId]=useState<string>()
  const [newOrder,setNewOrder]=useState(false)
  const [navigationLocked,setNavigationLocked]=useState(false)
  const corrente=useRef<Modifica|null>(null),[bozzeMail]=useState(()=>new Map<string,BozzaMail>())
  const [leaving,ask]=useState<{target:typeof section;nome:string;nota?:string}|null>(null)
  const [view,reopen]=useState(0)
  async function loadIdentity() {
    const user = await get<Identity>('/api/accesso',{method:'POST'})
    const [result,pref] = await Promise.all([
      get<{dati:Mandante[]}>('/api/mandanti?bozze=1'),
      get<Aspetto>('/api/aspetto').catch(()=>istituzionale)
    ])
    applica(pref);ferma(false)
    setIdentity(user); setMandanti(result.dati)
    if(result.dati.length===1){setMandante(result.dati[0].id)}
  }
  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const {data} = await auth.getSession()
        if (active && data?.user) await loadIdentity()
      } catch (e) { if(active) setError(e instanceof Error ? e.message : 'Accesso non disponibile') }
      finally {if(active) setBusy(false)}
    })()
    return () => {active=false}
  },[])
  async function signIn(e:FormEvent) {
    e.preventDefault(); setBusy(true);setError('')
    try {
      const result = await auth.signIn.email({email,password})
      if (result.error) throw new Error('Accesso non riuscito: verifica email, password e abilitazione.')
      await loadIdentity()
    } catch (e) {setError(e instanceof Error ? e.message : 'Accesso non disponibile')}
    finally {setPassword('');setBusy(false)}
  }
  async function signOut() {
    bozzeMail.clear();setBusy(true); setIdentity(null); setMandanti([]);setMandante('');setError('');setSection('home');setNewOrder(false)
    try {const result=await auth.signOut();if(result.error)throw new Error('Uscita non completata. Riprova.')} catch {setError('Uscita non completata. Riprova.')}
    finally {setBusy(false)}
  }
  const selected=mandanti.find(m=>m.id===mandante)
  const inizio=!!selected&&section==='home'
  const admin=!!identity&&amministratore(identity.profilo)
  const nav = [
    {id:'home' as const,label:'Panoramica',icon:LayoutDashboard,allowed:true},
    {id:'promemoria' as const,label:'I miei promemoria',icon:Bell,allowed:true},
    {id:'ditte' as const,label:'Ditte mandanti',icon:Building2,allowed:true},
    {id:'bozze' as const,label:'Order entry',icon:ClipboardList,allowed:!!selected?.ordini},
    {id:'archivi' as const,label:'Ordini e fatture',icon:Archive,allowed:!!(selected?.ordini||selected?.fatture)},
    {id:'statistiche' as const,label:'Statistiche clienti',icon:ChartNoAxesCombined,allowed:!!selected?.clienti&&!!selected.ordini},
    {id:'clienti' as const,label:'Clienti',icon:Users,allowed:!!selected?.clienti},
    {id:'promo' as const,label:'Promo e volantini',icon:BadgePercent,allowed:!!(selected?.clienti&&selected?.articoli)},
    {id:'email' as const,label:'Documentazione promozionale/commerciale',icon:Mail,allowed:!!selected?.clienti},
    {id:'fasce' as const,label:'Particolarità',icon:Tags,allowed:!!(selected?.clienti&&selected?.articoli)},
    ...(admin?[{id:'utenti' as const,label:'Utenti e permessi',icon:ShieldCheck,allowed:true}]:[]),
    {id:'articoli' as const,label:'Catalogo articoli',icon:Package,allowed:!!selected?.articoli},
  ]
  function navigate(s:typeof section,newOrder=false,id?:string){setBozzaId(id);setNewOrder(newOrder);setSection(s)}
  function seleziona(id:string){
    setMandante(id);navigate('home');window.scrollTo(0,0)
  }
  function vai(target:typeof section){
    ask(null);setNavigationLocked(false);navigate(target);reopen(n=>n+1)
  }
  function menu(target:typeof section){
    const ed=corrente.current
    if(ed?.occupato||(!ed&&navigationLocked))return
    if(ed)ask({target,nome:ed.nome,nota:ed.nota})
    else vai(target)
  }
  const google=()=>{setBusy(true);setError('');void auth.signIn.social({provider:'google',callbackURL:window.location.origin+'/'}).then(r=>{if(r.error)setError('Accesso Google non riuscito.');setBusy(false)}).catch(()=>{setError('Accesso Google non disponibile.');setBusy(false)})}
  if(!identity)return <main className="ap-login" data-aptema="agenda"><div className="ap-login-brand"><AgendaBrand/><div><h1>Gestionale per agenti plurimandatari</h1><p>Ordini, clienti, listini e mandanti.</p></div><div className="ap-login-foot">Ambiente dimostrativo · Accesso riservato</div></div><div className="ap-login-main"><form onSubmit={signIn} className="ap-login-form"><span className="ap-tag">COLLAUDO</span><h2>Bentornato</h2><p>Accedi al tuo spazio di lavoro riservato.</p>{error&&<div role="alert" className="ap-error">{error}</div>}<label className="ap-label">Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nome@azienda.it"/></label><label className="ap-label">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="La tua password"/></label><button disabled={busy} className="ap-primary">{busy?'Attendere…':'Accedi'} <ArrowRight size={17}/></button><button type="button" disabled={busy} onClick={google} className="ap-secondary">Accedi con Google</button><button type="button" disabled={busy} onClick={()=>void signOut()} className="ap-text-btn">Azzera sessione</button><p className="ap-muted">Accesso consentito esclusivamente agli account autorizzati.</p></form></div></main>
  return <main className="ap-shell" data-aptema={tema}>
    {(selected||section==='ditte')&&<RicercaRapida key={mandante} mandante={mandante} request={get} clienti={!!selected?.clienti&&section!=='ditte'}/>}
    <aside className="ap-sidebar"><AgendaBrand/>
      <div className="ap-mandante-attiva" role="status" aria-live="polite" aria-atomic="true">
        {selected?<><span>Stai lavorando con la mandante</span>{' '}<strong>{selected.nome}</strong>{selected.attiva===false&&<small>Sospesa · Ordini in sola lettura</small>}</>:<span>Nessuna mandante selezionata</span>}
      </div>
      <nav>{nav.map(({id,label,icon:Icon,allowed})=><button key={id} aria-label={label} data-tooltip={!allowed&&!selected?"Seleziona una mandante per aprire "+label:label} onClick={()=>menu(id)} disabled={busy||!allowed} className={section===id?'active':''} aria-current={section===id?'page':undefined}><Icon size={19}/><span>{id==='email'?<>Documentazione promozionale/<wbr/>commerciale</>:label}</span></button>)}</nav><div className="ap-sidebar-bottom"><ShieldCheck size={18}/><div><strong>Collaudo protetto</strong><small>Dati riservati</small></div></div></aside>
    <div className="ap-main"><header className="ap-top"><div className="ap-context"><Building2 size={20}/><label><small>MANDANTE ATTIVA</small><select aria-label="Mandante" disabled={busy||navigationLocked} value={mandante} onChange={e=>seleziona(e.target.value)}><option value="">Seleziona mandante</option>{mandanti.map(m=><option key={m.id} value={m.id}>{m.nome}{m.attiva===false?' · Sospesa':''}</option>)}</select></label></div><div className="ap-user"><span className="ap-tag ap-tag-green"><span className="ap-dot"/> Collaudo</span><InfoVersione/><ProfiloAspetto nome={identity.nome} attuale={attuale} aspetto={aspetto} applica={applica} request={get}
      pausa={pausa} ferma={ferma} visibile={inizio}/><div className="ap-avatar">{identity.nome.slice(0,2).toUpperCase()}</div><span className="ap-user-name">{identity.nome}<small className="block ap-muted">{profili[identity.profilo]}</small></span><button aria-label="Esci" data-tooltip="Esci da AgenziaPro" className="ap-icon-btn" disabled={busy||navigationLocked} onClick={()=>void signOut()}><LogOut size={18}/></button></div></header>
    <Dialog open={!!leaving} onOpenChange={v=>{if(!v)ask(null)}}>
      <DialogContent className="ap-dialog">
        <DialogTitle>Stai uscendo dalla modifica di {leaving?.nome}, vuoi salvare?</DialogTitle>
        <DialogDescription>{leaving?.nota??'Se esci senza salvare perderai le modifiche apportate alla scheda.'}</DialogDescription>
        <div className="ap-actions">
          <button className="ap-primary" onClick={()=>{ask(null);if(leaving)corrente.current?.salva(()=>vai(leaving.target))}}>Salva ed esci</button>
          <button className="ap-secondary" onClick={()=>ask(null)}>Resta qui</button>
          <button className="ap-danger" onClick={()=>{if(leaving){corrente.current?.scarta?.();vai(leaving.target)}}}>Esci senza salvare</button>
        </div>
      </DialogContent>
    </Dialog>
    <GestionePromemoria request={get} mandante={selected?.clienti?mandante:undefined}><Uscita.Provider value={corrente}><div key={view} className={'ap-content'+(inizio?' at-inizio':'')}>
      {error&&<div role="alert" className="ap-error">{error}</div>}
    {section==='utenti'&&admin?<GestioneUtenti mandanti={mandanti} request={get}/>:section==='promemoria'?<AreaPromemoria admin={admin} request={get} mandanti={mandanti} apriBozza={(m,id)=>{setMandante(m);navigate('bozze',false,id);window.scrollTo(0,0)}}/>:section==='ditte'?<Mandanti ditte={mandanti} scelta={mandante} request={get} bloccaNavigazione={setNavigationLocked} aggiorna={setMandanti} seleziona={seleziona}/>:!selected?<><Preferiti request={get}/><div className="ap-panel ap-empty"><Building2 size={35}/><h2>Seleziona una ditta mandante</h2><p>{mandanti.length?'Usa il selettore in alto o apri Ditte mandanti dal menu.':'Nessuna mandante abilitata.'}</p></div></>:section==='home'||section==='statistiche'?<Dashboard key={mandante+section} sfondo={inizio&&<Copertina tema={tema} animato={aspetto.movimento&&!pausa}/>} mandante={selected} statistiche={section==='statistiche'} request={get} onNavigate={navigate}/>:section==='promo'?<Suspense fallback={<p>Caricamento campagne…</p>}><Campagne bozze={bozzeMail} key={mandante} mandante={selected} request={get} lock={setNavigationLocked}/></Suspense>:section==='email'?<Email archivioBozze={bozzeMail} ditte={mandanti.filter(m=>m.clienti)} key={mandante} mandante={mandante} nome={selected.nome} scrivi={selected.scrivi_clienti} request={get} bloccaNavigazione={setNavigationLocked}/>:section==='fasce'?<Particolarita key={mandante} mandante={mandante} request={get} bloccaNavigazione={setNavigationLocked} scrivi={selected.scrivi_clienti&&selected.sconto_manuale}/>:section==='bozze'?<OrderEntry key={mandante+section} mandante={mandante} nomeMandante={selected.nome} scrivi={selected.bozze} manuale={selected.sconto_manuale} request={get} bloccaNavigazione={setNavigationLocked} iniziale={bozzaId} nuovo={newOrder}/>:section==='clienti'||section==='articoli'?<><div className="ap-page-heading"><div><div className="ap-eyebrow">Area commerciale / Anagrafiche</div><h1>{section==='clienti'?'Clienti':'Catalogo articoli'}</h1><p>{selected.nome}</p></div></div><div className="ap-legacy"><Anagrafiche key={mandante+section} mandante={mandante} tipo={section} commerciale={selected.clienti&&selected.ordini} scrivi={selected.scrivi_clienti&&selected.clienti} request={get} bloccaNavigazione={setNavigationLocked}/></div></>:<Archivio bloccaNavigazione={setNavigationLocked} key={mandante} mandante={selected} request={get}/>}
    </div></Uscita.Provider></GestionePromemoria><footer className="ap-footer">AgenziaPro · Collaudo · Nessun inoltro alla mandante</footer></div>
    <Segnalazioni request={get} autore={identity.nome} mandante={selected} pagina={nav.find(item=>item.id===section)?.label??'AgenziaPro'}/>
  </main>
}
