import { useEffect, useState, type FormEvent } from 'react'
import { createAuthClient } from '@neon/auth'
import Anagrafiche from './Anagrafiche'
import BozzeOrdini from './BozzeOrdini'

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
  const [section,setSection]=useState<'archivi'|'clienti'|'articoli'|'bozze'>('archivi')
  const [navigationLocked,setNavigationLocked]=useState(false)
  const [rows,setRows] = useState<Row[]>([])
  const [lines,setLines] = useState<Row[]>([])
  const [offset,setOffset] = useState(0)
  const [loaded,setLoaded] = useState(false)
  async function loadIdentity() {
    const user = await get<Identity>('/api/me')
    const result = await get<{dati:Mandante[]}>('/api/mandanti?bozze=1')
    setIdentity(user); setMandanti(result.dati)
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
    setBusy(true); setIdentity(null); setMandanti([]);setMandante('');setRows([]);setLines([]);setLoaded(false);setOffset(0);setError('')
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
  const button='rounded bg-slate-700 px-4 py-2 text-white disabled:opacity-40'
  return <main className="min-h-screen bg-slate-50 p-4 text-slate-800 sm:p-8"><div className="mx-auto max-w-5xl space-y-5">
    <header className="rounded-xl bg-[#464F56] p-5 text-white"><h1 className="text-2xl font-bold">AgenziaPro</h1><p>COLLAUDO · database Neon · esclusivamente dati sintetici</p></header>
    {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
    {!identity ? <form onSubmit={signIn} className="mx-auto max-w-md space-y-4 rounded-xl bg-white p-6 shadow-sm"><h2 className="text-xl font-semibold">Accesso riservato</h2><p className="text-sm">Solo account autorizzati. Non è prevista registrazione pubblica via email.</p><label className="block">Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded border p-2"/></label><label className="block">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded border p-2"/></label><button disabled={busy} className={button}>{busy?'Attendere…':'Accedi'}</button> <button type="button" disabled={busy} onClick={()=>void signOut()} className="text-sm underline">Azzera sessione</button><button type="button" disabled={busy} onClick={()=>{setBusy(true);setError('');void auth.signIn.social({provider:'google',callbackURL:window.location.origin+'/'}).then(r=>{if(r.error)setError('Accesso Google non riuscito.');setBusy(false)}).catch(()=>{setError('Accesso Google non disponibile.');setBusy(false)})}} className="block w-full rounded border p-2">Accedi con Google</button></form> : <>
      <div className="flex items-center justify-between"><span>Utente: <strong>{identity.nome}</strong></span><button disabled={busy||navigationLocked} className={button} onClick={()=>void signOut()}>Esci</button></div>
      <div className="rounded-xl bg-white p-4 shadow-sm space-y-3">
        <label className="block text-sm font-medium">Ditta mandante<select aria-label="Mandante" disabled={busy||navigationLocked} value={mandante} onChange={e=>{setMandante(e.target.value);const m=mandanti.find(x=>x.id===e.target.value);setKind(m?.ordini?'ordini':'fatture');setSection('archivi');setRows([]);setLines([]);setLoaded(false);setOffset(0)}} className="mt-1 block w-full rounded border p-2"><option value="">Seleziona mandante</option>{mandanti.map(m=><option key={m.id} value={m.id}>{m.nome}</option>)}</select></label>
        <nav className="flex flex-wrap gap-2">{(['archivi','bozze','clienti','articoli'] as const).map(s=><button key={s} onClick={()=>setSection(s)} disabled={busy||navigationLocked||!selected||(s==='bozze'&&!selected.ordini)||(s==='clienti'&&!selected.clienti)||(s==='articoli'&&!selected.articoli)} className={(section===s?'bg-slate-700 text-white':'bg-slate-100')+' rounded px-4 py-2 disabled:opacity-40'}>{s==='archivi'?'Ordini e fatture':s==='bozze'?'Bozze ordini':s==='clienti'?'Clienti':'Articoli'}</button>)}</nav>
      </div>
      {section==='bozze'&&selected?<BozzeOrdini key={mandante+section} mandante={mandante} scrivi={selected.bozze} manuale={selected.sconto_manuale} request={get} bloccaNavigazione={setNavigationLocked}/>:section!=='archivi'&&section!=='bozze'&&selected?<Anagrafiche key={mandante+section} mandante={mandante} tipo={section} scrivi={selected.scrivi_clienti&&selected.clienti} request={get} bloccaNavigazione={setNavigationLocked}/>:<section className="space-y-3 rounded-xl bg-white p-4 shadow-sm"><h2 className="font-semibold">Consultazione archivi</h2><div className="flex flex-wrap gap-3"><select aria-label="Archivio" disabled={busy||!selected} value={kind} onChange={e=>{setKind(e.target.value as 'ordini'|'fatture');setRows([]);setLines([]);setLoaded(false);setOffset(0)}} className="rounded border p-2"><option value="ordini" disabled={!selected?.ordini}>Ordini</option><option value="fatture" disabled={!selected?.fatture}>Fatture</option></select><button disabled={busy||!selected||!selected[kind]} onClick={()=>void load()} className={button}>Consulta</button></div>
      {!mandanti.length&&<p>Nessun mandante abilitato.</p>}{busy&&<p>Caricamento…</p>}{loaded&&rows.length===0&&<p>Nessun documento.</p>}
      {rows.length>0&&<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Numero','Data','Stato/natura','Imponibile',''].map(c=><th key={c} className="p-2">{c}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={fmt(r.id)} className="border-t"><td className="p-2">{fmt(r.numero)}</td><td className="p-2">{fmt(r.data_ordine??r.data_documento).slice(0,10)}</td><td className="p-2">{fmt(r.stato??r.natura)}</td><td className="p-2">{fmt(r.imponibile)} {fmt(r.valuta)}</td><td>{kind==='ordini'&&<button disabled={busy} onClick={()=>void details(fmt(r.id))} className="underline">Righe</button>}</td></tr>)}</tbody></table></div>}
      {loaded&&<div className="flex gap-2"><button className={button} disabled={busy||offset===0} onClick={()=>void load(Math.max(0,offset-50))}>Precedente</button><button className={button} disabled={busy||rows.length<50} onClick={()=>void load(offset+50)}>Successiva</button></div>}
      {lines.length>0&&<div className="border-t pt-3"><h3 className="font-semibold">Righe ordine</h3>{lines.map(r=><p key={fmt(r.id)} className="py-2 text-sm">{fmt(r.codice_snapshot)} · {fmt(r.descrizione_snapshot)} · {fmt(r.quantita)} {fmt(r.um)} · {fmt(r.importo)} €</p>)}</div>}</section>}
    </>}
  </div></main>
}
