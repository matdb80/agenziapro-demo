import Preferiti from './Preferiti'
import Anagrafiche from './Anagrafiche'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from './components/ui/dialog'
import {useState,useRef,useEffect} from 'react'
import {ChartNoAxesCombined,FileText,ArrowRight,Plus,ArrowLeft,Download} from 'lucide-react'
import {dateIt,money} from './lib/order-entry'
import {useRead} from './hooks/useRead'
import type {Mandante} from './lib/mandanti'
import './panoramica.css'

type Props={sfondo?:React.ReactNode;mandante:Mandante;statistiche:boolean;request:<T>(path:string)=>Promise<T>;onNavigate:(s:'home'|'statistiche'|'bozze',newOrder?:boolean,bozzaId?:string)=>void}
type Draft={id:string;numero:number;cliente_nome:string;data_ordine:string;imponibile:number|string}
import type {Importo,Report,Totali,Cliente,SchedaStatistica} from './lib/statistiche'
import {elencoCompleto} from './lib/statistiche'
const importo=(n:Importo,v:string,dec=2)=>n==null?'—':Number(n).toLocaleString('it-IT',{minimumFractionDigits:dec,maximumFractionDigits:dec})+' '+(v==='EUR'?'€':v)
const intero=(n:number)=>n.toLocaleString('it-IT')
function Scostamento({oggi,prima}:{oggi:Importo;prima:Importo}){
 if(oggi==null||Number(prima)<=0)return <span className="ap-muted">—</span>
 const delta=(Number(oggi)/Number(prima)-1)*100
 return <span className={'ap-var '+(delta<0?'neg':delta>0?'pos':'')}>{delta.toLocaleString('it-IT',{maximumFractionDigits:1,signDisplay:'exceptZero'})}%</span>
}

function Quadro({d}:{d:Totali}){
 const [completi,cambia]=useState(false)
 if(!d.ordini)return <p className="ap-muted">Consultazione ordini non abilitata.</p>
 const anno=d.al.slice(0,4),prec=d.prima_al.slice(0,4)
 const chiuso=d.anni.find(a=>a.intero&&a.anno===Number(prec))
 const anni=d.anni.filter(a=>a.intero===completi)
 return <div className="ap-panel ap-quadro">
  <div className="ap-misure">
   <div><h2>Ordinato {anno}</h2><small>1 gennaio – {dateIt(d.al)}</small>
    <strong>{importo(d.ordinato,d.valuta)}</strong>
    {Number(d.precedente)>0&&d.ordinato!=null&&<div><Scostamento oggi={d.ordinato} prima={d.precedente}/> sul pari periodo {prec}</div>}
    <div>{intero(d.numero)} {d.numero===1?'ordine':'ordini'} · {intero(d.attivi)} {d.attivi===1?'cliente':'clienti'}</div>
   </div>
   <div><h2>Ordinato {prec}</h2><small>Pari periodo · 1 gennaio – {dateIt(d.prima_al)}</small>
    <strong>{importo(d.precedente,d.valuta)}</strong><div>{intero(d.numero_prec)} {d.numero_prec===1?'ordine':'ordini'}</div>
   </div>
   <div><h2>Ordinato {prec}</h2><small>Intero anno · 1 gennaio – 31 dicembre</small>
    <strong>{importo(chiuso?.ordinato??null,d.valuta)}</strong><div>{intero(chiuso?.numero??0)} {chiuso?.numero===1?'ordine':'ordini'}</div>
   </div>
  </div>
  <div className="ap-fonti">
   {d.ultimo&&<b>Ultimo ordine caricato del periodo il {dateIt(d.ultimo)}. </b>}
   Importi al netto degli sconti, IVA esclusa. Bozze escluse. La data dell’ultimo ordine non certifica la completezza dell’archivio.
   {d.attesa>0&&<b> Da inoltrare · {d.attesa} {d.attesa===1?'ordine':'ordini'} già nel totale per {importo(d.valore_attesa,d.valuta)}, separati dallo storico vendite.</b>}
   {d.archivio>0&&<> Sono inclusi {intero(d.archivio)} ordini storici con stato da verificare nei due periodi.</>}
  </div>
  <div className="ap-panel-head"><h2>Confronto annuale</h2><div className="ap-actions">
   {[false,true].map(v=><button type="button" className={v===completi?'ap-primary':'ap-secondary'} key={String(v)}
    aria-pressed={completi===v} onClick={()=>cambia(v)}>{v?'Anni interi':'Pari periodo'}</button>)}
  </div></div>
  <div className="ap-scroll"><table className="ap-table ap-anni" aria-label="Confronto annuale degli ordini">
   <thead><tr><th>Periodo</th><th>Ordinato netto</th><th>Ordini</th><th>Ordine medio</th><th>Pezzi ordinati</th><th>Netto medio di riga per pezzo</th></tr></thead>
   <tbody>{anni.map(a=>{
    const prec=anni.find(b=>b.anno===a.anno-1)
    return <tr key={a.anno}><td><b>{a.anno}</b><small className="ap-muted block">{completi?'Intero anno':'al '+dateIt(a.al).slice(0,5)}</small></td>
     {(['ordinato','numero','medio','pezzi','unitario'] as const).map(k=><td key={k}>
      {a[k]==null?'—':k==='numero'||k==='pezzi'?intero(Number(a[k])):importo(a[k],d.valuta,k==='unitario'?3:2)}
      {prec&&<div><Scostamento oggi={a[k]} prima={prec[k]}/></div>}
     </td>)}</tr>
   })}</tbody>
  </table></div>
  <div className="ap-fonti">Variazioni rispetto allo stesso periodo dell’anno precedente. L’ordine medio è l’ordinato diviso per il numero di ordini. La media per pezzo divide il totale netto delle righe in pezzi per la quantità, prima dello sconto di testata.
   {anni.some(a=>a.altre_um)&&' Le altre unità di misura sono escluse dal conteggio e dalla media per pezzo.'}
   {anni.some(a=>a.incomplete)&&' Dove il dettaglio manca o risulta incoerente, pezzi e prezzo medio non sono disponibili.'}
  </div>
 </div>
}

function Bozze({mandante,request,onNavigate,totale}:Props&{totale?:number}){
 const {data,error}=useRead<{dati:Draft[]}>(request,'/api/bozze?mandante='+mandante.id+'&limit=5')
 return <div className="ap-panel">
  <div className="ap-panel-title"><FileText size={19}/> <h2>Bozze ordini</h2>{totale!==undefined&&<b className="ap-tag">{intero(totale)}</b>}
   <button className="ap-text-btn ml-auto" onClick={()=>onNavigate('bozze')}>Tutte le bozze <ArrowRight size={15}/></button>
  </div>
  {error?<p role="alert" className="ap-error">{error}</p>:!data?<p className="ap-panel-head">Caricamento…</p>:
   !data.dati.length?<div className="ap-empty">Nessuna bozza salvata</div>:
   <div className="ap-scroll"><table className="ap-table">
    <thead><tr><th>Ultime bozze</th><th>Cliente</th><th>Data</th><th className="ap-num">Imponibile</th></tr></thead>
    <tbody>{data.dati.map(b=><tr key={b.id}><td><button className="ap-text-btn" onClick={()=>onNavigate('bozze',false,b.id)}>B-{b.numero}</button></td><td>{b.cliente_nome}</td><td>{dateIt(b.data_ordine)}</td><td className="ap-num">{money(b.imponibile)}</td></tr>)}</tbody>
   </table></div>}
 </div>
}

function Tabella({r,offset,pagina,limit,apri,scarica,inCorso,daApplicare}:{
 scarica:(c?:Cliente)=>void;inCorso:string;daApplicare:boolean;apri:(id:string)=>void;r:Report;offset:number;pagina:(n:number)=>void;limit:number}){
 const v=r.valuta
 return <section className="ap-panel">
  <div className="ap-panel-head"><h2><b>{intero(r.totale)} {r.totale===1?'cliente':'clienti'}</b></h2>
   <div className="ap-actions">
    {r.ordini&&<button type="button" className="ap-secondary" disabled={!r.totale||!!inCorso||daApplicare}
     data-tooltip="Scarica tutti i clienti che corrispondono ai filtri applicati, comprese le altre pagine"
     onClick={()=>scarica()}><Download size={16}/>{inCorso==='elenco'?'Preparazione…':'PDF elenco'}</button>}
    <button className="ap-secondary" disabled={!offset} onClick={()=>pagina(offset-limit)}>Precedente</button>
    <span>Pagina {offset/limit+1} di {Math.max(1,Math.ceil(r.totale/limit))}</span>
    <button className="ap-secondary" disabled={offset+limit>=r.totale} onClick={()=>pagina(offset+limit)}>Successiva</button>
   </div>
  </div>
  {!r.dati.length?<p className="ap-empty">Nessun cliente corrisponde ai filtri scelti.</p>:
   <div className="ap-scroll ap-clienti-scroll" key={offset}>
    <table className="ap-table ap-stat-clienti" aria-label="Indicatori per cliente">
     <thead><tr><th>Cliente</th>
      {r.ordini&&<><th>Ordini</th><th>Ordinato</th><th>Pari periodo {r.prima_al.slice(0,4)}</th><th>Var. %</th></>}
      {r.ordini&&<><th>Ordine medio</th><th>Netto medio di riga</th><th>Ultimo ordine</th></>}
     </tr></thead>
     <tbody>{r.dati.map(c=><tr key={c.id}>
      <td><button className="ap-text-btn" onClick={()=>apri(c.id)}>{c.ragione_sociale}</button><small className="block ap-muted">{c.codice_cliente}{c.provincia&&' · '+c.provincia}</small>
       {r.ordini&&<button type="button" className="ap-text-btn" disabled={!!inCorso||daApplicare}
        aria-label={'PDF cliente '+c.ragione_sociale} data-tooltip="Scarica la scheda statistica del cliente con confronto mensile e annuale"
        onClick={()=>scarica(c)}><Download size={14}/>{inCorso===c.id?'Preparazione…':'PDF cliente'}</button>}</td>
      {r.ordini&&<><td>{c.numero??0}</td><td><strong>{importo(c.ordinato,v)}</strong></td><td>{importo(c.precedente,v)}</td>
       <td>{!c.numero&&Number(c.precedente)>0?<span className="ap-var neg">Fermo</span>:<Scostamento oggi={c.ordinato} prima={c.precedente}/>}</td></>}
      {r.ordini&&<><td>{importo(c.medio,v)}</td>
       <td>{c.incomplete?<span className="ap-warning">Dettaglio incompleto</span>:c.prezzi.length?c.prezzi.map(p=><div key={p.um}>{importo(p.prezzo,v,3)} / {p.um}</div>):'—'}</td>
       <td>{c.ultimo?dateIt(c.ultimo):'—'}</td></>}
     </tr>)}</tbody>
    </table>
   </div>}
  <div className="ap-fonti">I filtri della tabella lasciano invariati i totali della mandante. Il trattino indica un dato assente o non confrontabile.
   {r.ordini&&' Il netto medio è calcolato prima dello sconto di testata, separatamente per unità di misura. Ultimo ordine considera tutto lo storico fino alla data selezionata.'}</div>
 </section>
}

export default function Dashboard(props:Props){
 const {mandante,request,statistiche,onNavigate}=props
 const [valuta,setValuta]=useState('EUR'),[al,setAl]=useState(''),[q,cerca]=useState(''),[termine,filtra]=useState('')
 const [ordine,ordina]=useState('ordinato'),[gruppo,seleziona]=useState('tutti'),[offset,pagina]=useState(0)
 const [scheda,apri]=useState<string>()
 const limit=30
 const params=new URLSearchParams({mandante:mandante.id,valuta})
 if(statistiche){
  if(al)params.set('al',al)
  for(const [k,v] of Object.entries({q:termine,ordine,gruppo,limit,offset}))params.set(k,String(v))
 }
 const path=(statistiche?'/api/statistiche-clienti?':'/api/panoramica?')+params
 const {data:d,error}=useRead<Report>(request,path)
 const [inCorso,prepara]=useState(''),[errorePdf,segnala]=useState('')
 const operazione=useRef(0)
 useEffect(()=>()=>{operazione.current++},[])
 const daApplicare=q.trim()!==termine
 async function scarica(c?:Cliente){
  if(inCorso||!d?.ordini||daApplicare)return
  const turno=++operazione.current
  prepara(c?.id??'elenco');segnala('')
  try{
   const {pdfCliente,pdfElenco}=await import('./lib/pdf-statistiche')
   const {nomeFile}=await import('./lib/pdf-agenda')
   const nome='Agenda-'+nomeFile(mandante.nome)+'-'
   if(c){
    const query=new URLSearchParams({mandante:mandante.id,cliente:c.id,al:d.al,valuta:d.valuta})
    const singolo=await request<SchedaStatistica>('/api/statistiche-clienti?'+query)
    if(turno!==operazione.current)return
    if(singolo.al!==d.al||singolo.valuta!==d.valuta)throw Error('Periodo o valuta non corrispondenti.')
    pdfCliente(singolo,mandante.nome,c.id).save(nome+'Cliente-'+nomeFile(c.codice_cliente)+'-'+d.al+'-'+d.valuta+'.pdf')
   }else{
    const tutti=await elencoCompleto(request,path,d)
    if(turno!==operazione.current)return
    pdfElenco(tutti,mandante.nome,{gruppo,ordine,termine}).save(nome+'Clienti-'+d.al+'-'+d.valuta+'.pdf')
   }
  }catch(e){if(turno===operazione.current)segnala(e instanceof Error?e.message:'PDF non disponibile. Riprova.')}
  finally{if(turno===operazione.current)prepara('')}
 }
 const oggi=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date())
 const opzioni=d?.valute??[valuta]
 return <section className="ap-work ap-panoramica">
  <header className="ap-page-heading">
   {props.sfondo}
   <div className="ap-identita">
    {d?.logo&&<img src={d.logo} alt={'Logo '+mandante.nome}/>}
    <div>{statistiche?<button className="ap-back" onClick={()=>onNavigate('home')}><ArrowLeft size={16}/> Panoramica</button>:<div className="ap-eyebrow">Panoramica commerciale</div>}
     <h1>{statistiche?'Statistiche clienti':mandante.nome}</h1>{statistiche&&<p>{mandante.nome}</p>}
    </div>
   </div>
   <div className="ap-actions">
    {statistiche&&<label className="ap-label">Dal 1° gennaio al<input type="date" min="2000-01-01" max={d?.oggi??oggi} value={al||d?.oggi||oggi}
      onChange={e=>{if(e.target.validity.valid){setAl(e.target.value);pagina(0)}}}/></label>}
    {opzioni.length>1&&<label className="ap-label">Valuta<select value={valuta} onChange={e=>{setValuta(e.target.value);pagina(0)}}>{opzioni.map(v=><option key={v}>{v}</option>)}</select></label>}
    {!statistiche&&mandante.bozze&&<button className="ap-primary" onClick={()=>onNavigate('bozze',true)}><Plus size={18}/> Nuovo ordine</button>}
   </div>
  </header>
  {!statistiche&&<Preferiti request={request}/>}
  {d?<Quadro d={d}/>:error?<p className="ap-error" role="alert">{error}</p>:<p role="status">Calcolo indicatori…</p>}
  {statistiche?<><form className="ap-stat-filtri" onSubmit={e=>{e.preventDefault();filtra(q.trim());pagina(0)}}>
    <label className="ap-label">Cliente<input type="search" value={q} maxLength={100} placeholder="Codice o ragione sociale" onChange={e=>{cerca(e.target.value);if(!e.target.value){filtra('');pagina(0)}}}/></label>
    <button className="ap-primary">Cerca</button>
    {mandante.ordini&&<label className="ap-label">Attività<select value={gruppo} onChange={e=>{seleziona(e.target.value);pagina(0)}}>
     <option value="tutti">Tutti i clienti</option><option value="attivi">Con ordini</option><option value="fermi">Senza riordini rispetto all’anno scorso</option><option value="calo">Ordinato in calo</option>
    </select></label>}
    <label className="ap-label">Ordina per<select value={ordine} onChange={e=>{ordina(e.target.value);pagina(0)}}>
     {mandante.ordini&&<><option value="ordinato">Ordinato più alto</option><option value="calo">Calo maggiore in valore</option><option value="ultimo">Ordine più recente</option><option value="frequenza">Numero di ordini</option></>}
     <option value="cliente">Ragione sociale</option>
    </select></label>
   </form>
   {daApplicare&&<p className="ap-muted">Premi Cerca per applicare il filtro prima di scaricare il PDF.</p>}
   {errorePdf&&<p className="ap-error" role="alert">{errorePdf}</p>}
   {d&&<Tabella scarica={scarica} inCorso={inCorso} daApplicare={daApplicare} apri={apri} r={d} offset={offset} pagina={pagina} limit={limit}/>}</>:<>
    {mandante.clienti&&mandante.ordini&&<button className="ap-stat-link" onClick={()=>onNavigate('statistiche')}>
     <ChartNoAxesCombined size={25}/><span><b>Statistiche clienti</b><small>Confronta ordinato, prezzi medi e frequenza degli ordini. Individua chi non ha riordinato.</small></span><ArrowRight size={21}/></button>}
    {mandante.ordini&&<Bozze {...props} totale={d?.bozze}/>}
   </>}
  {scheda&&<Dialog open onOpenChange={v=>{if(!v)apri(undefined)}}>
   <DialogContent className="ap-dialog ap-dialog-wide">
    <DialogTitle>Scheda cliente · {mandante.nome}</DialogTitle>
    <DialogDescription>Consultazione dalle statistiche</DialogDescription>
    <Anagrafiche tipo="clienti" mandante={mandante.id} iniziale={scheda} scrivi={false} request={request}
     chiudi={()=>apri(undefined)} bloccaNavigazione={()=>{}}/>
   </DialogContent>
  </Dialog>}
 </section>
}
