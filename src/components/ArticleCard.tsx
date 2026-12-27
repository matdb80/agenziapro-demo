import {Promemoria} from '../Promemoria'
import {useRef,useState} from 'react'
import OrderLookup,{type LookupItem} from './OrderLookup'
import {cercaClienti} from '../lib/ricerca'
import MovimentiArticolo from './MovimentiArticolo'
import {dateIt,money} from '../lib/order-entry'
import {fmt,tipi,type Fascia} from '../lib/fasce'
import {useRead} from '../hooks/useRead'
import {ArticleHistory} from './CommercialLookup'

type Ambito='cliente'|'mandante'
type Regola={tipo:string;valore:number;ambito:string;dal:string|null;al:string|null;soglia:number|null}
type Cliente={codice:string;nome:string;attivo:boolean;sconto_riga:number|null;sconto_testata:number|null;fasce:Fascia[];condizioni:Regola[]}
type Scheda={oggi:string;codice:string;descrizione:string;famiglia:string|null;descrizione_famiglia:string|null;listini:{anno:number;prezzo:number;um:string}[];
 promo:Regola[];clienti:Cliente[];totale:number}
type Props={
 request:<T>(path:string,init?:RequestInit)=>Promise<T>
 q:string;cliente:string;nomeCliente?:string;articolo:string;anno?:number;chiudi:()=>void
 riga?:{netto:number|string;quantita:number|string;um:string;valuta:string;listino:number|string;condizione:string}
}
const tipo:Record<string,string>={netto:'Netto concordato',speciale_pct:'Sconto speciale',speciale_netto:'Prezzo speciale',
 minima:'Quantità minima',promo_pct:'Sconto promozionale',promo_netto:'Netto promozionale'}
const numero=(v:string|number)=>Number(v).toLocaleString('it-IT',{maximumFractionDigits:6})
const valore=(r:Regola)=>r.tipo.endsWith('_pct')?numero(r.valore)+'%':r.tipo==='minima'?numero(r.valore):money(r.valore,3)
function Regole({righe}:{righe:Regola[]}){
 return righe.map((r,i)=><div className="ap-article-rule" key={i}>
  <span>{tipo[r.tipo]??r.tipo} · {r.ambito.toLowerCase()}</span>
  <strong>{valore(r)}</strong>
  <small>{r.soglia!==null&&'Da '+numero(r.soglia)+' · '}
   {r.dal?'Dal '+dateIt(r.dal):''}{r.al?' al '+dateIt(r.al):''}{!r.dal&&!r.al&&'Senza scadenza'}</small>
 </div>)
}

function CondizioniCliente({c}:{c:Cliente}){
 return <section className="ap-article-client">
  <div className="ap-article-head">
   <strong>{c.codice} · {c.nome}{!c.attivo&&' (inattivo)'}</strong>
   {c.sconto_riga!==null&&c.sconto_testata!==null&&<span>Sconto riga <b>{fmt(c.sconto_riga)}%</b> · Testata <b>{fmt(c.sconto_testata)}%</b></span>}
  </div>
  <Regole righe={c.condizioni}/>
  {c.fasce.map(f=><div key={f.soglia} className="ap-article-rule">
   <span>{tipi[f.tipo]}</span><strong>{f.tipo==='netto'?money(f.valore,3):fmt(f.valore)+'%'}</strong>
   <small>Da {fmt(f.soglia)} · Fascia quantità</small>
  </div>)}
  {!c.condizioni.length&&!c.fasce.length&&c.sconto_riga===null&&<p className="ap-muted">Nessuna condizione specifica per questo cliente.</p>}
 </section>
}

export function FamilyCode({codice,descrizione}:{codice:string;descrizione?:string|null}){
 const testo=descrizione?.trim()
 return <span className="ap-fam" title={testo||''} aria-label={'Famiglia '+codice+(testo?' · '+testo:'')}>Fam. {codice}</span>
}

export function ArticleCard({request,q,cliente,nomeCliente,articolo,anno,chiudi,riga}:Props){
 const catalogo=!cliente
 const [ambito,scegli]=useState<Ambito>(catalogo?'mandante':'cliente'),[offset,pagina]=useState(0),[storico,vediOrdini]=useState(catalogo)
 const [filtro,filtra]=useState<LookupItem>()
 const input=useRef<HTMLInputElement>(null)
 const corrente=ambito==='cliente'?cliente:filtro?.id
 const scope=corrente?'cliente':'mandante'
 const mandante=new URLSearchParams(q).get('mandante')??''
 const path='/api/scheda-articolo'+q+'&articolo='+encodeURIComponent(articolo)+'&ambito='+scope+
  (corrente?'&cliente='+encodeURIComponent(corrente):'')+'&offset='+offset
 const {data,error}=useRead<Scheda>(request,path)
 const elenco=data?.listini??[]
 const annoRif=anno??Number(data?.oggi.slice(0,4))
 const listino=elenco.find(l=>l.anno===annoRif)
 return <div className="ap-article-card">
  {data&&catalogo&&<div><strong>{data.codice}</strong><Promemoria origine={{tipo:'articolo',id:articolo,clienteId:corrente||undefined}} label={'articolo '+data.codice}/></div>}
  {data&&!catalogo&&<header>
   <h3><span>{data.codice}</span><Promemoria origine={{tipo:'articolo',id:articolo,clienteId:corrente||undefined}} label={'articolo '+data.codice}/> · {data.descrizione}</h3>
   <p className="ap-muted">Famiglia · {data.famiglia||'Non indicata'}{data.descrizione_famiglia&&' · '+data.descrizione_famiglia}</p>
  </header>}
  {riga&&<div className="ap-article-head ap-article-row">
   <strong>Riga ordine · {numero(riga.quantita)} {riga.um}</strong>
   <span>Listino {numero(riga.listino)} {riga.valuta}</span>
   <span>{riga.condizione}</span>
   <strong>Netto {numero(riga.netto)} {riga.valuta} / {riga.um}</strong>
  </div>}
  <div className={catalogo?'ap-scheda-strumenti':'ap-scheda-ordine'}>
  {catalogo?<div className="ap-direction" role="group" aria-label="Consultazione articolo">
    <button className="ap-folder" type="button" aria-pressed={storico} onClick={()=>vediOrdini(true)}>Vendite e ordini</button>
    <button className="ap-folder" type="button" aria-pressed={!storico} onClick={()=>vediOrdini(false)}>Condizioni clienti</button>
  </div>:<div className="ap-article-head">
   <div role="group" aria-label="Ambito delle condizioni" className="ap-article-head">
    {(['cliente','mandante'] as const).map(v=><button type="button" className="ap-folder" key={v}
     aria-pressed={ambito===v&&!filtro} onClick={()=>{scegli(v);filtra(undefined);pagina(0)}}>
      {v==='cliente'?'Cliente dell’ordine':'Tutti i clienti della mandante'}
    </button>)}
   </div>
   <button type="button" className="ap-text-btn" onClick={()=>vediOrdini(!storico)}>{storico?'Torna alle condizioni':'Vedi ordini precedenti'}</button>
  </div>}
  <div className="ap-filter-cliente">
   <OrderLookup label="Cerca cliente" placeholder="Codice o ragione sociale" inputRef={input}
    search={cercaClienti(request,mandante,false)} select={c=>{scegli('mandante');filtra(c);pagina(0)}} selected={filtro?filtro.code+' · '+filtro.name:undefined}/>
   {filtro&&<button type="button" className="ap-secondary" onClick={()=>{filtra(undefined);pagina(0)}}>Tutti i clienti</button>}
  </div>
  </div>
  {ambito==='cliente'&&nomeCliente&&storico&&<strong>{nomeCliente}</strong>}
  {error?<p className="ap-error" role="alert">{error}</p>:!data?<p role="status">Caricamento…</p>:<>
    {(!storico||catalogo)&&<>
    <div className="ap-article-head">
     <strong>Condizioni in corso al {dateIt(data.oggi)}</strong>
     {catalogo&&data.famiglia&&<span className="ap-muted">Famiglia {data.famiglia}{data.descrizione_famiglia&&' · '+data.descrizione_famiglia}</span>}
     <span>Listino {annoRif} · {listino?<b>{money(listino.prezzo,3)} / {listino.um}</b>:'Non disponibile'}</span>
    </div>
    {!!elenco.length&&<details><summary>Listini annuali ({elenco.length})</summary>
     {elenco.map(l=><div className="ap-article-rule" key={l.anno}><span>{l.anno}</span><strong>{money(l.prezzo,3)} / {l.um}</strong></div>)}
    </details>}
    {data.promo.length?<section className="ap-article-client"><strong>Promozioni per tutti i clienti</strong><Regole righe={data.promo}/></section>:
     <p className="ap-muted">Nessuna promozione in corso.</p>}
    </>}
    {!storico&&<>
    {scope==='mandante'&&<div className="ap-article-head">
     <strong>{data.totale?'Clienti con condizioni · '+(offset+1)+'–'+(offset+data.clienti.length)+' di '+data.totale:'Nessuna condizione per singolo cliente.'}</strong>
     {(data.totale>25||offset>0)&&<div className="ap-actions">
      <button type="button" className="ap-secondary" disabled={!offset} onClick={()=>pagina(offset-25)}>Precedente</button>
      <button type="button" className="ap-secondary" disabled={offset+25>=data.totale} onClick={()=>pagina(offset+25)}>Successiva</button>
     </div>}
    </div>}
    <div className="ap-article-customers" key={path}>{data.clienti.map(c=><CondizioniCliente key={c.codice} c={c}/>)}</div>
    <small className="ap-muted">Le condizioni di oggi possono differire da quelle della riga per data, quantità e sconti manuali. La consultazione non modifica l’ordine.</small>
    </>}
   </>}
  {catalogo&&<div hidden={!storico}><MovimentiArticolo request={request} q={q} cliente={corrente} articolo={articolo}/></div>}
  {storico&&!catalogo&&<ArticleHistory key={corrente??'tutti'} ambitoFisso={scope} request={request} q={q} cliente={corrente??cliente} articolo={articolo}/>}
  <div className="ap-actions"><button type="button" className="ap-secondary" onClick={chiudi}>{catalogo?'Torna al catalogo':'Torna all’ordine'} <kbd>Esc</kbd></button></div>
 </div>
}
