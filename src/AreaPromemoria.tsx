import {useEffect,useState} from 'react'
import {CalendarDays,Check,Users,Inbox,RefreshCw,RotateCcw,Send} from 'lucide-react'
import type {Mandante} from './lib/mandanti'
import {periodiConsegna,type CalendarioConsegne,type PeriodoConsegna,type VocePromemoria,type ElencoPromemoria} from './lib/promemoria'
import {GestionePromemoria,Promemoria} from './Promemoria'
import {dateIt} from './lib/order-entry'
import './area-promemoria.css'

type Props={apriBozza:(mandante:string,id:string)=>void;admin:boolean;mandanti:Mandante[];request:<T>(path:string,init?:RequestInit)=>Promise<T>}
const periodi:Record<PeriodoConsegna,string>={
 tutte:'Tutte',passate:'Date passate',oggi:'Oggi',prossime:'Prossimi 7 giorni',future:'Più avanti'
}
const stati={aperti:'Da fare',completati:'Completati',tutti:'Tutti'}
const posta={simulata:'Email simulata',accettata:'Email accettata',in_corso:'Invio in corso',incerto:'Invio incerto',errore:'Email rifiutata'}
const data=(s:string)=>new Date(s).toLocaleString('it-IT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Rome'})
const path='/api/miei-promemoria'
const messaggio=(e:unknown)=>e instanceof Error?e.message:'Operazione non riuscita.'

export default function AreaPromemoria({mandanti,request,admin,apriBozza}:Props){
 const [vista,cambia]=useState<'ricevuti'|'inviati'|'agenzia'|'consegne'>('ricevuti')
 const [periodo,impostaPeriodo]=useState<PeriodoConsegna>('tutte')
 const consegne=vista==='consegne'
 const abilitate=mandanti.filter(m=>m.clienti&&m.ordini)
 const [stato,seleziona]=useState<keyof typeof stati>('aperti')
 const [mandante,filtra]=useState(''),[q,cerca]=useState(''),[offset,pagina]=useState(0)
 const [tick,aggiorna]=useState(0),[busy,attendi]=useState(false)
 const [info,mostra]=useState(''),[alert,avvisa]=useState('')
 const [risultato,carica]=useState<{url:string;tick:number;data?:ElencoPromemoria|CalendarioConsegne;error?:string}>()
 const url=path+'?'+new URLSearchParams({vista,...(consegne?{periodo}:{stato}),q:q.trim(),offset:String(offset),...(mandante?{mandante}:{})})
 useEffect(()=>{
  let live=true
  const timer=window.setTimeout(()=>void request<ElencoPromemoria|CalendarioConsegne>(url)
   .then(data=>{if(live)carica({url,tick,data})}).catch(e=>{if(live)carica({url,tick,error:messaggio(e)})}),180)
  return ()=>{live=false;window.clearTimeout(timer)}
 },[request,url,tick])
 const r=risultato?.url===url&&risultato.tick===tick?risultato:undefined
 const elenco=r?.data&&'aperti' in r.data?r.data:undefined
 const calendario=r?.data&&'data_oggi' in r.data?r.data:undefined
 const conteggi=elenco?{aperti:elenco.aperti,completati:elenco.tutti-elenco.aperti,tutti:elenco.tutti}:null
 const totale=consegne?calendario?.[periodo]??0:conteggi?.[stato]??0
 function reset(n=0){pagina(n);mostra('');avvisa('')}
 async function completa(item:VocePromemoria){
  if(busy||!item.mio)return
  attendi(true);avvisa('');mostra('')
  try{
   await request(path,{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id:item.id,revisione:item.revisione,completato:!item.completato_il})})
   mostra(item.completato_il?'Promemoria riaperto.':'Promemoria completato.')
   if(offset&&stato!=='tutti'&&elenco?.dati.length===1)pagina(offset-25)
   aggiorna(n=>n+1)
  }catch(e){avvisa(messaggio(e))}finally{attendi(false)}
 }
 return <section className="ap-inbox">
  <div className="ap-page-heading"><div><h1>{vista==='agenzia'?'Promemoria dell’agenzia':'I miei promemoria'}</h1>
   <p>{consegne?'Date indicative delle ultime revisioni salvate. Una data passata non conferma un ritardo. Usa la campanella per creare un promemoria.':vista==='agenzia'?'Tutti gli utenti delle mandanti abilitate. Solo il destinatario può completare o riaprire un’attività.':vista==='ricevuti'?'Attività assegnate a te, comprese quelle che hai creato per te.':'Segui le attività che hai assegnato e l’esito delle email.'}</p>
  </div><button className="ap-secondary" disabled={busy} onClick={()=>{reset();aggiorna(n=>n+1)}}><RefreshCw size={16}/> Aggiorna</button></div>
  <div className="ap-panel">
   <fieldset className="ap-inbox-filtri" disabled={busy}>
    <div className="ap-direction" role="group" aria-label="Casella">
     <button className="ap-folder" aria-pressed={vista==='ricevuti'} onClick={()=>{cambia('ricevuti');reset()}}><Inbox size={16}/> Ricevuti</button>
     <button className="ap-folder" aria-pressed={vista==='inviati'} onClick={()=>{cambia('inviati');reset()}}><Send size={16}/> Inviati</button>
     {!!abilitate.length&&<button className="ap-folder" aria-pressed={consegne} onClick={()=>{
      if(!abilitate.some(m=>m.id===mandante))filtra('')
      cambia('consegne');impostaPeriodo('tutte');reset()
     }}><CalendarDays size={16}/> Consegne</button>}
     {admin&&<button className="ap-folder" aria-pressed={vista==='agenzia'} onClick={()=>{cambia('agenzia');seleziona('tutti');reset()}}><Users size={16}/> Agenzia</button>}
    </div>
    <label className="ap-label">{consegne?'Cerca nelle consegne':'Cerca nei promemoria'}<input type="search" maxLength={120} placeholder={consegne?'Cliente, bozza, ordine o riferimento':'Cliente, ordine, articolo, nome o note'} value={q} onChange={e=>{cerca(e.target.value);reset()}}/></label>
    <label className="ap-label">Filtra per mandante<select value={mandante} onChange={e=>{filtra(e.target.value);reset()}}>
     <option value="">Tutte le mandanti</option>{(consegne?abilitate:mandanti.filter(m=>m.clienti&&(m.ordini||m.articoli))).map(m=><option key={m.id} value={m.id}>{m.nome}</option>)}
    </select></label>
   </fieldset>
   {consegne?<div role="group" aria-label="Periodo di consegna" className="ap-inbox-stati">
    {periodiConsegna.map(k=><button type="button" key={k} aria-pressed={k===periodo}
      onClick={()=>{impostaPeriodo(k);reset()}}>{periodi[k]} {calendario&&<span>{calendario[k]}</span>}</button>)}
   </div>:<div role="group" aria-label="Stato attività" className="ap-inbox-stati">
    {(Object.keys(stati) as (keyof typeof stati)[]).map(k=><button key={k} disabled={busy} aria-pressed={k===stato}
     onClick={()=>{seleziona(k);reset()}}>{stati[k]} {conteggi&&<span>{conteggi[k]}</span>}</button>)}
   </div>}
   {info&&<p role="status" className="ap-success">{info}</p>}
   {(alert||r?.error)&&<p role="alert" className="ap-error">{alert||r?.error}</p>}
   {!r&&<p className="ap-empty" role="status">Caricamento…</p>}
   {calendario&&!calendario.dati.length&&<div className="ap-empty">
    <CalendarDays size={26}/><b>Nessuna consegna in questa selezione</b>
    <span>{q||mandante||periodo!=='tutte'||offset?'Controlla i filtri o aggiorna l’elenco.':'In Order entry, compila la data indicativa di consegna e salva la bozza.'}</span>
   </div>}
   {calendario?.dati.map(c=><article key={c.id} className="ap-inbox-voce ap-consegna" data-periodo={c.periodo}>
    <div className="ap-consegna-data">
     <time dateTime={c.data_consegna}>{dateIt(c.data_consegna)}</time>
     <span>{c.periodo==='passate'?'Data passata':periodi[c.periodo]}</span>
    </div>
    <div className="ap-consegna-rif">
     <div className="ap-inbox-meta"><b>{c.mandante}</b><span>B-{c.numero} · Rev. {c.revisione} · {dateIt(c.data_ordine)}</span></div>
     <h2>{c.cliente_nome}</h2>
     {c.originale&&<p className="ap-inbox-rif">Ordine originale {c.originale}</p>}
     {c.riferimento&&<p className="ap-inbox-rif">{c.riferimento}</p>}
    </div>
    <div className="ap-actions">
     <GestionePromemoria mandante={c.mandante_id} request={request}>
      <Promemoria origine={{tipo:'bozza',id:c.id,revisione:c.revisione}} label={'consegna B-'+c.numero}/>
     </GestionePromemoria>
     <button type="button" className="ap-secondary" aria-label={'Apri bozza B-'+c.numero}
      onClick={()=>apriBozza(c.mandante_id,c.id)}>Apri bozza</button>
    </div>
   </article>)}
   {elenco&&!elenco.dati.length&&<div className="ap-empty"><Inbox size={26}/><b>Nessun promemoria {stato==='aperti'?'da fare':stato==='completati'?'completato':''}</b>
    <span>{q||mandante?'Prova a cambiare i filtri.':'Usa la campanella accanto a un articolo, un ordine o una riga per creare un promemoria.'}</span></div>}
   {elenco?.dati.map(item=>{
    const d=item.dettagli
    return <article className="ap-inbox-voce" key={item.id}>
     <div>
      <div className="ap-inbox-meta"><span className={'ap-tag '+(item.completato_il?'ap-tag-green':'')}>{item.completato_il?'Completato':'Da fare'}</span>
       <b>{item.mandante}</b><time dateTime={item.istante}>{data(item.istante)}</time>
       {vista==='agenzia'&&d?'Da '+d.mittente+' a '+d.destinatario:item.mio&&item.autore?'Per me':d&&(vista==='ricevuti'?'Da '+d.mittente:'A '+d.destinatario)}
      </div>
      {d?<><h2>{d.cliente}</h2><p className="ap-inbox-rif">{d.riferimenti.join(' · ')}</p><p className="ap-inbox-nota">{d.note}</p></>:<p className="ap-inbox-nota">{item.precedente}</p>}
      <div className="ap-inbox-meta">{(item.autore||vista==='agenzia')&&<span>{posta[item.stato]}</span>}
       {item.completato_il&&<span>Completato il {data(item.completato_il)}</span>}</div>
     </div>
     {item.mio&&<button disabled={busy} className={item.completato_il?'ap-secondary':'ap-primary'} onClick={()=>void completa(item)}>
      {item.completato_il?<><RotateCcw size={16}/> Riapri</>:<><Check size={17}/> Segna come fatto</>}
     </button>}
    </article>
   })}
   {!!(elenco||calendario)&&(totale>25||offset>0)&&<div className="ap-panel-head">
    <button className="ap-secondary" disabled={busy||!offset} onClick={()=>reset(offset-25)}>Precedente</button>
    <span>{offset<totale?(offset+1)+'–'+Math.min(offset+25,totale)+' di '+totale:'Nessun risultato in questa pagina'}</span>
    <button className="ap-secondary" disabled={busy||offset+25>=totale} onClick={()=>reset(offset+25)}>Successiva</button>
   </div>}
  </div>
 </section>
}
