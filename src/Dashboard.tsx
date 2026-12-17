import {useEffect,useState} from 'react'
import {ClipboardList,Users,Package,Archive,ArrowRight,Plus,FileText,CheckCircle2} from 'lucide-react'
import {money,dateIt} from './lib/order-entry'
type Section='home'|'archivi'|'clienti'|'articoli'|'bozze'
type Props={mandante:{id:string;nome:string;ordini:boolean;fatture:boolean;clienti:boolean;articoli:boolean;bozze:boolean};user:string;request:<T>(path:string)=>Promise<T>;onNavigate:(s:Section,newOrder?:boolean)=>void}
type Draft={id:string;numero:number;cliente_nome:string;data_ordine:string;imponibile:number|string}
export default function Dashboard({mandante,user,request,onNavigate}:Props){
 const [data,setData]=useState<{drafts:Draft[]|null;clienti:number|null;articoli:number|null;ordini:number|null}>({drafts:null,clienti:null,articoli:null,ordini:null})
 const [errors,setErrors]=useState(false)
 useEffect(()=>{
   let alive=true;const q='?mandante='+encodeURIComponent(mandante.id)+'&limit=100'
   const fetchData=async()=>{
     const results=await Promise.allSettled([mandante.ordini?request<{dati:Draft[]}>('/api/bozze'+q):Promise.resolve(null),mandante.clienti?request<{dati:unknown[]}>('/api/clienti'+q):Promise.resolve(null),mandante.articoli?request<{dati:unknown[]}>('/api/articoli'+q):Promise.resolve(null),mandante.ordini?request<{dati:unknown[]}>('/api/ordini'+q):Promise.resolve(null)])
     if(!alive)return
     const value=<T,>(r:PromiseSettledResult<T>)=>r.status==='fulfilled'?r.value:null
     setData({drafts:value(results[0])?.dati??null,clienti:value(results[1])?.dati.length??null,articoli:value(results[2])?.dati.length??null,ordini:value(results[3])?.dati.length??null});setErrors(results.some(r=>r.status==='rejected'))
   };void fetchData();return()=>{alive=false}
 },[mandante,request])
 const cards=[{title:'Bozze registrate',amount:data.drafts?.length??null,icon:ClipboardList,section:'bozze' as const,visible:mandante.ordini},{title:'Clienti',amount:data.clienti,icon:Users,section:'clienti' as const,visible:mandante.clienti},{title:'Articoli a catalogo',amount:data.articoli,icon:Package,section:'articoli' as const,visible:mandante.articoli},{title:'Ordini storici',amount:data.ordini,icon:Archive,section:'archivi' as const,visible:mandante.ordini}]
 return <section className="ap-work"><div className="ap-page-heading"><div><div className="ap-eyebrow">Area commerciale / Panoramica</div><h1>Buon lavoro, {user}</h1><p>La tua operatività per {mandante.nome}.</p></div></div>
 <div className="ap-hero"><div><div className="ap-eyebrow">ORDER ENTRY</div><h2>Un ordine, pochi passaggi.</h2><p>Seleziona il cliente, inserisci i codici e lascia ad AgenziaPro il calcolo di prezzi e condizioni.</p>{mandante.bozze&&<button className="ap-hero-btn" onClick={()=>onNavigate('bozze',true)}><Plus size={19}/> Nuovo ordine <ArrowRight size={17}/></button>}</div><div className="ap-hero-art" aria-hidden="true"><div><ClipboardList size={58}/><span><CheckCircle2 size={26}/></span></div></div></div>
 {errors&&<p className="ap-error">Alcuni riepiloghi non sono disponibili. Le singole sezioni sono accessibili in base ai permessi.</p>}
 <div className="ap-kpis">{cards.filter(c=>c.visible).map(({title,amount,icon:Icon,section})=><button className="ap-kpi" key={section} onClick={()=>onNavigate(section)}><div><Icon size={20}/><ArrowRight size={16}/></div><strong>{amount===null?'—':amount>=100?'100+':amount}</strong><span>{title}</span></button>)}</div>
 <p className="ap-count-note">Conteggi dei primi 100 record accessibili per sezione; non rappresentano statistiche complete.</p>
 {mandante.ordini&&<div className="ap-panel"><div className="ap-panel-title"><FileText size={19}/> Ultime bozze salvate <button className="ap-text-btn ml-auto" onClick={()=>onNavigate('bozze')}>Tutte le bozze <ArrowRight size={15}/></button></div>{data.drafts?.length?<div className="ap-scroll"><table className="ap-table"><thead><tr><th>Documento</th><th>Cliente</th><th>Data</th><th>Imponibile</th></tr></thead><tbody>{data.drafts.slice(0,5).map(b=><tr key={b.id}><td><span className="ap-tag">B-{b.numero}</span></td><td>{b.cliente_nome}</td><td>{dateIt(b.data_ordine)}</td><td className="ap-num">{money(b.imponibile)}</td></tr>)}</tbody></table></div>:<div className="ap-empty"><FileText size={30}/>{data.drafts===null?'Riepilogo non ancora disponibile':'Nessuna bozza salvata'}</div>}</div>}
 </section>
}
