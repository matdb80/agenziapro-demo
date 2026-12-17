import RicercaRapida from './components/RicercaRapida'
import Email from './Email'
import { useEffect, useState, type FormEvent } from 'react'
import { createAuthClient } from '@neon/auth'
import Anagrafiche from './Anagrafiche'
import OrderEntry from './OrderEntry'
import Particolarita from './Particolarita'
import Dashboard from './Dashboard'
import {Mail,Tags,LayoutDashboard,ClipboardList,Archive,Users,Package,ShieldCheck,Building2,LogOut,ArrowRight,ChevronRight} from 'lucide-react'
import {dateIt,money} from './lib/order-entry'
import agendaLogo from './assets/agenda-originale.webp'
import './connected.css'

function AgendaBrand() {
  return <div className="ap-logo">
    <div className="ap-original"><div role="img" aria-label="AGENDA · Agenzia di rappresentanze" style={{maskImage:'url('+agendaLogo+')',WebkitMaskImage:'url('+agendaLogo+')'}}/></div>
  </div>
}

const auth = createAuthClient(import.meta.env.VITE_NEON_AUTH_URL as string)
type Identity = { nome:string }
type Mandante = { id:string; nome:string; ordini:boolean; fatture:boolean;clienti:boolean;articoli:boolean;scrivi_clienti:boolean;bozze:boolean;sconto_manuale:boolean }
type Row = Record<string,unknown>
const fmt = (v:unknown) => typeof v === 'string' || typeof v === 'number' ? String(v) : '—'
async function get<T>(path:string,init?:RequestInit):Promise<T> {
  const {data,error} = await auth.token()
  if (error || !data?.token) throw new Error('Sessione non disponibile. Accedi nuovamente.')
  const headers=new Headers(init?.headers);headers.set('Authorization',`Bearer ${data.token}`)
  const response = await fetch(path,{...init,headers,cache:'no-store'})
  if (!response.ok) {
    const body=await response.json().catch(()=>({}))
    throw new Error(response.status === 401 ? 'Account non abilitato oppure sessione scaduta.' : response.status === 403 ? 'Operazione non autorizzata.' : typeof body.error==='string'?body.error:'Servizio temporaneamente non disponibile.')
  }
  return response.json() as Promise<T>
}
export default function Connected() {
  const [identity,setIdentity] = useState<Identity|null>(null)
  const [mandanti,setMandanti] = useState<Mandante[]>([])
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(true)
  const [error,setError] = useState('')
  const [mandante,setMandante] = useState('')
  const [kind,setKind] = useState<'ordini'|'fatture'>('ordini')
  const [section,setSection]=useState<'home'|'archivi'|'clienti'|'articoli'|'bozze'|'fasce'|'email'>('home')
  const [newOrder,setNewOrder]=useState(false)
  const [navigationLocked,setNavigationLocked]=useState(false)
  const [rows,setRows] = useState<Row[]>([])
  const [lines,setLines] = useState<Row[]>([])
  const [offset,setOffset] = useState(0)
  const [loaded,setLoaded] = useState(false)
  async function loadIdentity() {
    const user = await get<Identity>('/api/me')
    const result = await get<{dati:Mandante[]}>('/api/mandanti?bozze=1')
    setIdentity(user); setMandanti(result.dati)
    if(result.dati.length===1){setMandante(result.dati[0].id);setKind(result.dati[0].ordini?'ordini':'fatture')}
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
    setBusy(true); setIdentity(null); setMandanti([]);setMandante('');setRows([]);setLines([]);setLoaded(false);setOffset(0);setError('');setSection('home');setNewOrder(false)
    try {const result=await auth.signOut();if(result.error)throw new Error('Uscita non completata. Riprova.')} catch {setError('Uscita non completata. Riprova.')}
    finally {setBusy(false)}
  }
  async function load(next=0) {
    setBusy(true);setError('');setRows([]);setLines([]);setLoaded(false)
    try {const result=await get<{dati:Row[]}>(`/api/${kind}?mandante=${encodeURIComponent(mandante)}&offset=${next}`);setRows(result.dati);setOffset(next);setLoaded(true)}
    catch(e){setError(e instanceof Error?e.message:'Errore')}
    finally{setBusy(false)}
  }
  async function details(id:string) {
    setBusy(true);setLines([]);setError('')
    try{setLines((await get<{dati:Row[]}>(`/api/ordini/${encodeURIComponent(id)}/righe`)).dati)}catch(e){setError(e instanceof Error?e.message:'Errore')}finally{setBusy(false)}
  }
  const selected=mandanti.find(m=>m.id===mandante)
  const nav = [
    {id:'home' as const,label:'Panoramica',icon:LayoutDashboard,allowed:true},
    {id:'bozze' as const,label:'Order entry',icon:ClipboardList,allowed:!!selected?.ordini},
    {id:'archivi' as const,label:'Ordini e fatture',icon:Archive,allowed:!!(selected?.ordini||selected?.fatture)},
    {id:'clienti' as const,label:'Clienti',icon:Users,allowed:!!selected?.clienti},
    {id:'email' as const,label:'Documentazione promozionale/commerciale',icon:Mail,allowed:!!selected?.clienti},
    {id:'fasce' as const,label:'Particolarità',icon:Tags,allowed:!!(selected?.clienti&&selected?.articoli)},
    {id:'articoli' as const,label:'Catalogo articoli',icon:Package,allowed:!!selected?.articoli},
  ]
  function navigate(s:typeof section,newOrder=false){setNewOrder(newOrder);setSection(s)}
  const google=()=>{setBusy(true);setError('');void auth.signIn.social({provider:'google',callbackURL:window.location.origin+'/'}).then(r=>{if(r.error)setError('Accesso Google non riuscito.');setBusy(false)}).catch(()=>{setError('Accesso Google non disponibile.');setBusy(false)})}
  if(!identity)return <main className="ap-login"><div className="ap-login-brand"><AgendaBrand/><div><h1>Gestionale per agenti plurimandatari</h1><p>Ordini, clienti, listini e mandanti.</p></div><div className="ap-login-foot">Ambiente dimostrativo · Accesso riservato</div></div><div className="ap-login-main"><form onSubmit={signIn} className="ap-login-form"><span className="ap-tag">COLLAUDO</span><h2>Bentornato</h2><p>Accedi al tuo spazio di lavoro riservato.</p>{error&&<div role="alert" className="ap-error">{error}</div>}<label className="ap-label">Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nome@azienda.it"/></label><label className="ap-label">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="La tua password"/></label><button disabled={busy} className="ap-primary">{busy?'Attendere…':'Accedi'} <ArrowRight size={17}/></button><button type="button" disabled={busy} onClick={google} className="ap-secondary">Accedi con Google</button><button type="button" disabled={busy} onClick={()=>void signOut()} className="ap-text-btn">Azzera sessione</button><p className="ap-muted">Accesso consentito esclusivamente agli account autorizzati.</p></form></div></main>
  const pager=loaded&&<div className="ap-panel-head"><span className="ap-muted">{rows.length} documenti visualizzati</span><div className="ap-actions"><button className="ap-secondary" disabled={busy||offset===0} onClick={()=>void load(Math.max(0,offset-50))}>Precedente</button><button className="ap-secondary" disabled={busy||rows.length<50} onClick={()=>void load(offset+50)}>Successiva</button></div></div>
  return <main className="ap-shell">
    {selected&&<RicercaRapida key={mandante} mandante={mandante} request={get} clienti={selected.clienti}/>} 
    <aside className="ap-sidebar"><AgendaBrand/><div className="ap-nav-heading">AREA DI LAVORO</div><nav>{nav.map(({id,label,icon:Icon,allowed})=><button key={id} onClick={()=>navigate(id)} disabled={busy||navigationLocked||!allowed} className={section===id?'active':''} aria-current={section===id?'page':undefined}><Icon size={19}/><span>{label}</span></button>)}</nav><div className="ap-sidebar-bottom"><ShieldCheck size={18}/><div><strong>Collaudo protetto</strong><small>Dati riservati</small></div></div></aside>
    <div className="ap-main"><header className="ap-top"><div className="ap-context"><Building2 size={20}/><label><small>MANDANTE ATTIVO</small><select aria-label="Mandante" disabled={busy||navigationLocked} value={mandante} onChange={e=>{setMandante(e.target.value);const m=mandanti.find(x=>x.id===e.target.value);setKind(m?.ordini?'ordini':'fatture');navigate('home');setRows([]);setLines([]);setLoaded(false);setOffset(0)}}><option value="">Seleziona mandante</option>{mandanti.map(m=><option key={m.id} value={m.id}>{m.nome}</option>)}</select></label></div><div className="ap-user"><span className="ap-tag ap-tag-green"><span className="ap-dot"/> Collaudo</span><div className="ap-avatar">{identity.nome.slice(0,2).toUpperCase()}</div><span className="ap-user-name">{identity.nome}</span><button aria-label="Esci" title="Esci" className="ap-icon-btn" disabled={busy||navigationLocked} onClick={()=>void signOut()}><LogOut size={18}/></button></div></header>
    <div className="ap-content">{error&&<div role="alert" className="ap-error">{error}</div>}
    {!selected?<div className="ap-panel ap-empty"><Building2 size={35}/><h2>Seleziona una ditta mandante</h2><p>{mandanti.length?'Scegli il contesto di lavoro dal menu in alto.':'Nessun mandante abilitato.'}</p></div>:section==='home'?<Dashboard key={mandante} mandante={selected} user={identity.nome} request={get} onNavigate={navigate}/>:section==='email'?<Email key={mandante} mandante={mandante} nome={selected.nome} scrivi={selected.scrivi_clienti} request={get} bloccaNavigazione={setNavigationLocked}/>:section==='fasce'?<Particolarita key={mandante} mandante={mandante} request={get} bloccaNavigazione={setNavigationLocked} scrivi={selected.scrivi_clienti&&selected.sconto_manuale}/>:section==='bozze'?<OrderEntry key={mandante+section} mandante={mandante} nomeMandante={selected.nome} scrivi={selected.bozze} manuale={selected.sconto_manuale} request={get} bloccaNavigazione={setNavigationLocked} nuovo={newOrder}/>:section==='clienti'||section==='articoli'?<><div className="ap-page-heading"><div><div className="ap-eyebrow">Area commerciale / Anagrafiche</div><h1>{section==='clienti'?'Clienti':'Catalogo articoli'}</h1><p>{selected.nome}</p></div></div><div className="ap-legacy"><Anagrafiche key={mandante+section} mandante={mandante} tipo={section} scrivi={selected.scrivi_clienti&&selected.clienti} request={get} bloccaNavigazione={setNavigationLocked}/></div></>:<><div className="ap-page-heading"><div><div className="ap-eyebrow">Area commerciale / Documenti</div><h1>Ordini e fatture</h1><p>Consulta i documenti storici del mandante selezionato.</p></div></div><section className="ap-panel ap-archive"><div className="ap-panel-head"><div className="ap-actions"><select aria-label="Archivio" disabled={busy||!selected} value={kind} onChange={e=>{setKind(e.target.value as 'ordini'|'fatture');setRows([]);setLines([]);setLoaded(false);setOffset(0)}}><option value="ordini" disabled={!selected.ordini}>Ordini</option><option value="fatture" disabled={!selected.fatture}>Fatture</option></select><button disabled={busy||!selected[kind]} onClick={()=>void load()} className="ap-primary">Consulta archivio</button></div><span className="ap-muted">Sola lettura</span></div>
      {busy&&<div className="ap-empty">Caricamento…</div>}{!busy&&loaded&&rows.length===0&&<div className="ap-empty">Nessun documento.</div>}{!loaded&&!busy&&<div className="ap-empty"><Archive size={32}/> Seleziona un archivio e consulta i documenti.</div>}
      {pager}
      {rows.length>0&&<div className="ap-scroll"><table className="ap-table"><thead><tr>{['Numero','Data','Stato/natura','Imponibile',''].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={fmt(r.id)}><td><strong>{fmt(r.numero)}</strong></td><td>{dateIt(fmt(r.data_ordine??r.data_documento))}</td><td><span className="ap-tag">{fmt(r.stato??r.natura).replaceAll('_',' ')}</span></td><td className="ap-num">{Number(r.imponibile).toLocaleString('it-IT',{minimumFractionDigits:2})} {fmt(r.valuta)}</td><td>{kind==='ordini'&&<button disabled={busy} onClick={()=>void details(fmt(r.id))} className="ap-secondary">Righe <ChevronRight size={15}/></button>}</td></tr>)}</tbody></table></div>}
      {pager}
      {lines.length>0&&<div className="ap-panel-head ap-archive-lines"><h3>Righe del documento selezionato</h3>{lines.map(r=><p key={fmt(r.id)}>{fmt(r.codice_snapshot)} · {fmt(r.descrizione_snapshot)} · {fmt(r.quantita)} {fmt(r.um)} · {money(fmt(r.importo))}</p>)}</div>}</section></>}
    </div><footer className="ap-footer">AgenziaPro · Collaudo · Nessun inoltro alla mandante</footer></div>
  </main>
}
