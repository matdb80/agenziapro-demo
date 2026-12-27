import {useEffect,useState} from 'react'
import {nuovaBozza,schemaBozza,type DatiBozza,type CalcoloBozza,type BozzaSalvata,type RigaBozza} from './lib/bozze'

type Props={mandante:string;scrivi:boolean;manuale:boolean;request:<T>(path:string,init?:RequestInit)=>Promise<T>;bloccaNavigazione:(locked:boolean)=>void}
type Cliente={id:string;codice_cliente:string;ragione_sociale:string;attivo:boolean}
type Articolo={id:string;codice:string;descrizione:string}
type Elenco={id:string;numero:number;revisione:number;cliente_nome:string;riferimento:string;data_ordine:string;imponibile:number|string}
const btn='rounded bg-slate-700 px-4 py-2 text-white disabled:opacity-40'
const secondary='rounded border border-slate-300 px-3 py-2 disabled:opacity-40'
const input='mt-1 w-full rounded border p-2'
const euro=(n:number|string,dec=2)=>Number(n).toLocaleString('it-IT',{minimumFractionDigits:dec,maximumFractionDigits:dec})+' €'
const campi=[['riferimento','Riferimento ordine',120],['tipo_ordine','Tipo ordine',80],['consegna','Consegna',160],['destinatario','Destinatario diverso',250],['indirizzo_destinazione','Indirizzo destinazione diversa',300],['note','Note ordine',2000]] as const

export default function BozzeOrdini({mandante,scrivi,manuale,request,bloccaNavigazione}:Props){
 const [lista,setLista]=useState<Elenco[]>([])
 const [offset,setOffset]=useState(0),[altre,setAltre]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[msg,setMsg]=useState('')
 const [editor,setEditor]=useState<{id:string;numero?:number;rev:number;dati:DatiBozza}|null>(null)
 const [calcolo,setCalcolo]=useState<CalcoloBozza|null>(null)
 const [confermato,setConfermato]=useState(false)
 const [cq,setCq]=useState(''),[aq,setAq]=useState('')
 const [clienti,setClienti]=useState<Cliente[]>([]),[articoli,setArticoli]=useState<Articolo[]>([])
 const [clientName,setClientName]=useState('')
 const [articleNames,setArticleNames]=useState<Record<string,string>>({})
 const [loaded,setLoaded]=useState(false)
 useEffect(()=>{bloccaNavigazione(busy||!!editor);return ()=>bloccaNavigazione(false)},[busy,editor,bloccaNavigazione])
 useEffect(()=>{if(!editor||!scrivi)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[editor,scrivi])
 const q='?mandante='+encodeURIComponent(mandante)
 const fail=(e:unknown)=>setError(e instanceof Error?e.message:'Operazione non riuscita')
 const post=(body:unknown):RequestInit=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 async function elenco(next=0){setBusy(true);setError('');try{const r=await request<{dati:Elenco[];altre:boolean}>('/api/bozze'+q+'&offset='+next);setLista(r.dati);setAltre(r.altre);setOffset(next);setLoaded(true)}catch(e){fail(e)}finally{setBusy(false)}}
 async function apri(id:string){setBusy(true);setError('');setMsg('');try{const r=await request<BozzaSalvata>('/api/bozze/'+id+q);setEditor({id:r.id,numero:r.numero,rev:r.revisione,dati:r.dati});setCalcolo(r.calcolo);setConfermato(false);setClienti([]);setArticoli([]);setClientName(r.calcolo.cliente.nome);setArticleNames(Object.fromEntries(r.calcolo.righe.map(a=>[a.articolo_id,a.codice+' · '+a.descrizione])))}catch(e){fail(e)}finally{setBusy(false)}}
 function cambia(dati:DatiBozza){if(!editor)return;setEditor({...editor,dati});setCalcolo(null);setConfermato(false);setError('')}
 function riga(i:number,d:RigaBozza){if(editor)cambia({...editor.dati,righe:editor.dati.righe.map((r,j)=>i===j?d:r)})}
 async function cerca(tipo:'clienti'|'articoli'){setBusy(true);setError('');try{if(tipo==='clienti'){const r=await request<{dati:Cliente[]}>('/api/clienti'+q+'&q='+encodeURIComponent(cq));setClienti(r.dati.filter(c=>c.attivo))}else{const r=await request<{dati:Articolo[]}>('/api/articoli'+q+'&q='+encodeURIComponent(aq));setArticoli(r.dati)}}catch(e){fail(e)}finally{setBusy(false)}}
 async function calcola(){if(!editor||busy)return;const v=schemaBozza.safeParse(editor.dati);if(!v.success){setError('Completa cliente, data, anno listino e almeno una riga con quantità valida.');return}setBusy(true);setError('');setConfermato(false);try{const r=await request<CalcoloBozza>('/api/bozze/calcola'+q,post(v.data));setCalcolo(r);setConfermato(true)}catch(e){setCalcolo(null);fail(e)}finally{setBusy(false)}}
 async function salva(){if(!editor||!calcolo||!confermato||busy||!scrivi)return;const v=schemaBozza.safeParse(editor.dati);if(!v.success)return;setBusy(true);setError('');try{const r=await request<BozzaSalvata>('/api/bozze'+q,post({id:editor.id,revisione:editor.rev,dati:v.data,versione_calcolo:calcolo.versione_calcolo}));setEditor(null);setCalcolo(null);setConfermato(false);setMsg('Bozza B-'+r.numero+' salvata · revisione '+r.revisione);await elenco()}catch(e){fail(e);setConfermato(false)}finally{setBusy(false)}}
 const d=editor?.dati
 return <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
 <h2 className="text-xl font-semibold">Ordini · bozze</h2>
 <p className="text-sm text-slate-600">Collaudo con listini e condizioni inventati. Le bozze non vengono inoltrate e non modificano lo storico. Il numero B-… è provvisorio.</p>
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}{msg&&<p role="status" className="rounded bg-green-50 p-3 text-green-800">{msg}</p>}
 {!editor?<><div className="flex flex-wrap gap-2"><button className={btn} disabled={busy} onClick={()=>void elenco()}>Mostra bozze</button>{scrivi&&<button className={secondary} disabled={busy} onClick={()=>{setEditor({id:crypto.randomUUID(),rev:0,dati:nuovaBozza()});setCalcolo(null);setConfermato(false);setClienti([]);setArticoli([]);setError('');setMsg('')}}>+ Nuovo ordine</button>}</div>
 {loaded&&!lista.length&&<p>Nessuna bozza salvata.</p>}<div className="space-y-2">{lista.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3"><div><strong>B-{b.numero} · {b.cliente_nome}</strong><p className="text-sm">{String(b.data_ordine).slice(0,10)} · {b.riferimento||'Senza riferimento'} · {euro(b.imponibile)} · Rev. {b.revisione}</p></div><button className={secondary} disabled={busy} onClick={()=>void apri(b.id)}>Apri</button></div>)}</div>
 {loaded&&<div className="flex gap-2"><button className={secondary} disabled={busy||!offset} onClick={()=>void elenco(Math.max(0,offset-50))}>Precedente</button><button className={secondary} disabled={busy||!altre} onClick={()=>void elenco(offset+50)}>Successiva</button></div>}</>:d&&<>
 <h3 className="font-semibold">{editor.numero?'Bozza B-'+editor.numero+' · Rev. '+editor.rev:'Nuova bozza'}</h3>
 <fieldset disabled={busy||!scrivi} className="space-y-4">
 <div className="grid gap-3 sm:grid-cols-2"><label>Data ordine *<input className={input} type="date" value={d.data_ordine} onChange={e=>cambia({...d,data_ordine:e.target.value})}/></label><label>Anno listino *<input className={input} type="number" min={2000} max={2100} value={d.anno_listino||''} onChange={e=>cambia({...d,anno_listino:Number(e.target.value)})}/></label></div>
 <div className="space-y-2"><label className="block">Cerca cliente (codice, ragione sociale, città)<input className={input} value={cq} maxLength={100} onChange={e=>setCq(e.target.value)}/></label><button className={secondary} onClick={()=>void cerca('clienti')}>Cerca cliente</button>
 {clienti.map(c=><button key={c.id} className="block w-full rounded border p-2 text-left" onClick={()=>{cambia({...d,cliente_id:c.id});setClienti([c]);setClientName(c.ragione_sociale)}}>{d.cliente_id===c.id?'✓ ':''}{c.codice_cliente} · {c.ragione_sociale}</button>)}
 <p className="text-sm">{d.cliente_id?'Cliente selezionato: '+clientName:'Seleziona un cliente *'}</p></div>
 <div className="grid gap-3 sm:grid-cols-2">{campi.map(([key,label,max])=><label key={key} className={key==='note'?'sm:col-span-2':''}>{label}{key==='note'?<textarea className={input} rows={3} maxLength={max} value={d[key]} onChange={e=>cambia({...d,[key]:e.target.value})}/>:<input className={input} maxLength={max} value={d[key]} onChange={e=>cambia({...d,[key]:e.target.value})}/>}</label>)}</div>
 <div className="space-y-2 border-t pt-3"><h3 className="font-semibold">Righe ordine</h3><label className="block">Cerca articolo per codice, descrizione o famiglia<input className={input} value={aq} maxLength={100} onChange={e=>setAq(e.target.value)}/></label><button className={secondary} onClick={()=>void cerca('articoli')}>Cerca articolo</button>
 {articoli.map(a=><button key={a.id} className="block w-full rounded border p-2 text-left" disabled={d.righe.length>=40} onClick={()=>{setArticleNames(prev=>({...prev,[a.id]:a.codice+' · '+a.descrizione}));cambia({...d,righe:[...d.righe,{articolo_id:a.id,quantita:'1',sconto_manuale:null}]})}}>+ {a.codice} · {a.descrizione}</button>)}
 {d.righe.map((r,i)=><div key={i} className="space-y-2 rounded border p-3"><strong>{i+1}. {articleNames[r.articolo_id]??'Articolo selezionato'}</strong>
 <div className="grid gap-2 sm:grid-cols-2"><label>Quantità *<input className={input} inputMode="decimal" value={r.quantita} onChange={e=>riga(i,{...r,quantita:e.target.value.replace(',','.')})}/></label>{manuale&&<label>Sconto manuale % (facoltativo)<input className={input} inputMode="decimal" value={r.sconto_manuale??''} onChange={e=>riga(i,{...r,sconto_manuale:e.target.value.replace(',','.')||null})}/></label>}</div>
 <div className="flex flex-wrap gap-2"><button className={secondary} data-tooltip="Sposta la riga in alto" aria-label={'Sposta in alto la riga '+(i+1)} disabled={i===0} onClick={()=>{const righe=[...d.righe];[righe[i-1],righe[i]]=[righe[i],righe[i-1]];cambia({...d,righe})}}>↑</button><button className={secondary} data-tooltip="Sposta la riga in basso" aria-label={'Sposta in basso la riga '+(i+1)} disabled={i===d.righe.length-1} onClick={()=>{const righe=[...d.righe];[righe[i],righe[i+1]]=[righe[i+1],righe[i]];cambia({...d,righe})}}>↓</button><button className={secondary} onClick={()=>cambia({...d,righe:d.righe.filter((_,j)=>i!==j)})}>Rimuovi riga</button></div></div>)}</div>
 </fieldset>
 {calcolo&&<div className="space-y-2 rounded bg-slate-50 p-4"><h3 className="font-semibold">{confermato?'Calcolo verificato dal server':'Ultimo calcolo salvato'}</h3><p>{calcolo.cliente.codice} · {calcolo.cliente.nome}<br/>{calcolo.cliente.indirizzo} {calcolo.cliente.cap} {calcolo.cliente.citta} · {calcolo.cliente.pagamento}</p>
 {calcolo.righe.map((r,i)=><div key={i} className="border-t py-2"><strong>{r.codice} · {r.descrizione}</strong><p className="text-sm">{r.quantita} {r.um} × {euro(r.netto,3)} · {r.sconto} (listino {euro(r.listino,3)})</p><p>{euro(r.importo)}</p>{r.sotto_minima&&<p className="text-sm font-semibold text-red-700">Quantità minima: {r.minima} {r.um}. Bozza consentita, non pronta all’inoltro.</p>}</div>)}
 <p>Somma righe: {euro(calcolo.lordo)} · Sconto testata: {calcolo.sconto_testata}%</p><p className="text-xl font-bold">Imponibile: {euro(calcolo.imponibile)}</p></div>}
 <div className="flex flex-wrap gap-2">{scrivi&&<><button className={secondary} disabled={busy} onClick={()=>void calcola()}>Calcola prezzi</button><button className={btn} disabled={busy||!confermato} onClick={()=>void salva()}>Salva bozza</button></>}<button className={secondary} disabled={busy} onClick={()=>{if(!scrivi||window.confirm('Chiudere la scheda senza salvare le modifiche?')){setEditor(null);setCalcolo(null);setError('');setConfermato(false)}}}>{scrivi?'Annulla senza salvare':'Chiudi'}</button>{editor.rev>0&&scrivi&&<button className={secondary} disabled={busy} onClick={()=>{if(window.confirm('Riaprire l’ultima revisione salvata?'))void apri(editor.id)}}>Ricarica bozza</button>}</div>
 </>}
 </section>
}
