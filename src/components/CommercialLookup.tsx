import {useRead} from '../hooks/useRead'
import {useState} from 'react'
import {ArrowDown,ArrowUp} from 'lucide-react'
import {variazione,variazioneVendita,scontoRigaStorica,type RigaStorica} from '../lib/storico'
import {dateIt,priceSource} from '../lib/order-entry'
import type {CalcoloBozza} from '../lib/bozze'
type Request=<T>(path:string,init?:RequestInit)=>Promise<T>
type Hist={importo:string;numero:string;data_ordine:string;valuta:string;quantita:string;um:string;netto_unitario:string;codice_snapshot:string;descrizione_snapshot:string;cliente_nome:string|null;listino_unitario:string;sconti_sequenza:string[]}
type Listini={fasce?:{soglia:number;valore:number;tipo:string}[];codice:string;descrizione:string;famiglia:string|null;listini:{anno:number;prezzo:number;um:string}[];generali:{sconto_riga:number;sconto_testata:number}|null;condizioni:{id:string;tipo:string;valore:number;dal:string|null;al:string|null;soglia:number|null;ambito:string}[]}
type Activity={ordini:{numero:string;data_ordine:string;stato:string;valuta:string;imponibile:string}[]|null;altre_ordini:boolean;fatture:{natura:string;valuta:string;verificato:boolean;documenti:number;imponibile:string}[]|null}
const decimal=(v:string|number,d=2)=>Number(v).toLocaleString('it-IT',{minimumFractionDigits:d,maximumFractionDigits:d})
const labels:Record<string,string>={netto:'Netto concordato',speciale_pct:'Sconto speciale',speciale_netto:'Prezzo speciale',minima:'Minimo quantità',promo_pct:'Promozione %',promo_netto:'Promozione a netto',fattura:'Fatture',nota_credito:'Note di credito',da_classificare:'Da classificare'}
const valueLabel=(tipo:string,n:number)=>tipo.endsWith('_pct')?decimal(n)+'%':tipo==='minima'?String(n):decimal(n,3)
function Loading({error}:{error?:string}){return error?<p className="ap-error" role="alert">{error}</p>:<p role="status">Caricamento…</p>}
type Confronto=Pick<Hist,'numero'|'data_ordine'|'valuta'|'um'|'netto_unitario'>
type SalesPage={dati:(Hist & {stato:string;riga_id?:string;precedente?:Confronto|null})[];altre:boolean;dal:string;al:string}
type SalesProps={
 request:Request;q:string;cliente:string;articolo:string
 dataOrdine:string;documento:string
} & (
 | {attuale?:CalcoloBozza['righe'][number];annoListino:number;originale?:never}
 | {originale:RigaStorica & {valuta:string};annoListino?:never;attuale?:never}
)
const formatPrice=(value:string|number)=>Number(value).toLocaleString('it-IT',{minimumFractionDigits:3,maximumFractionDigits:6})
const venditePerPagina=50
const suggerimentoVariazione="variazione rispetto all'ordine precedente per questo cliente"

function VariazioneVendita({valore}:{valore:string}){
 // Segui il segno visualizzato, così anche le variazioni arrotondate a 0,00% restano neutre.
 return <span className="ap-sales-change">
  {valore.startsWith('+')&&<ArrowUp aria-hidden="true" size={16} strokeWidth={2.75} color="var(--agenda-green)"/>}
  {valore.startsWith('-')&&<ArrowDown aria-hidden="true" size={16} strokeWidth={2.75} color="var(--agenda-red)"/>}
  {valore}
 </span>
}

export function CustomerArticleSales({request,q,cliente,articolo,attuale,originale,dataOrdine,annoListino,documento}:SalesProps){
 const [pagina,setPagina]=useState<{offset:number;base?:Confronto|null;daVerificare?:boolean}>({offset:0})
 const {offset}=pagina
 // Ordine decrescente. La riga in più serve da riferimento per l'ultima vendita visibile.
 const path='/api/storico-articolo'+q+'&cliente='+encodeURIComponent(cliente)+'&articolo='+encodeURIComponent(articolo)+'&periodo=24m&limit='+(venditePerPagina+1)+'&offset='+offset
  +(originale?'&riga='+encodeURIComponent(originale.id):'')
 const {data,error}=useRead<SalesPage>(request,path)
 if(!data)return <><Loading error={error}/>{!!offset&&error&&<button type="button" className="ap-secondary" onClick={()=>setPagina({offset:0})}>Prima pagina</button>}</>
 // Per una bozza si usa l'ultima vendita. Per una riga di archivio si
 // conservano sia i valori originali sia il suo precedente cronologico.
 const prima=data.dati[0]
 const selezionata=originale&&prima?.riga_id===originale.id
 const daVerificare=offset?pagina.daVerificare:selezionata&&prima.stato==='storico_non_classificato'
 const base=offset?pagina.base:originale?(selezionata?prima.precedente:null):prima
 const vaiA=(nuovoOffset:number)=>setPagina({offset:nuovoOffset,base,daVerificare})
 const confronto=originale?variazioneVendita(originale,base??undefined):base?variazione(attuale,base):'—'
 const riferimento=base?(originale?'alla vendita precedente':'all’ultima vendita')+' del '+dateIt(base.data_ordine)+' (n. '+base.numero+')':''
 const corrente=originale?{
  quantita:Number(originale.quantita),um:originale.um,valuta:originale.valuta,listino:originale.listino_unitario,
  sconto:scontoRigaStorica(originale),netto:originale.netto_unitario,importo:originale.importo
 }:attuale&&{...attuale,valuta:'EUR'}
 const condizione=attuale&&/^\d+(\.\d+)?%$/.test(attuale.sconto)
  ?parseFloat(attuale.sconto).toLocaleString('it-IT',{maximumFractionDigits:6})+'%':corrente?.sconto
 const visibili=data.dati.slice(selezionata?1:0,venditePerPagina)
 const altre=data.dati.length>venditePerPagina || data.altre
 const archivio=visibili.some(h=>h.stato==='storico_non_classificato')
 return <>
  <div className="ap-sales-period">
   <strong>La prima riga mostra l’ordine che stai visualizzando.</strong>
   <span>Storico dal {dateIt(data.dal)} al {dateIt(data.al)}</span>
  </div>
  <div className="ap-scroll ap-sales-scroll">
    <table className="ap-table ap-sales" aria-label="Ordine corrente e vendite al cliente per questo articolo negli ultimi 24 mesi">
     <thead><tr><th>Data ordine</th><th>Qtà ordinata</th><th>Prezzo listino</th><th>Condizione</th><th>Netto unit.</th><th>Importo</th><th tabIndex={0} data-tooltip={originale?suggerimentoVariazione:'Ordine corrente rispetto all’ultima vendita. Ogni vendita rispetto alla precedente.'}>Variazione</th></tr></thead>
     <tbody>
      <tr className="ap-sales-current">
       <td>
        <span className="ap-sales-badge">Ordine corrente</span>
        <strong>{dateIt(dataOrdine)||'—'}</strong>
        <small className="ap-muted block">{documento}</small>
        {daVerificare&&<small className="ap-muted block">Stato da verificare</small>}
       </td>
       <td data-label="Qtà ordinata">{corrente?corrente.quantita.toLocaleString('it-IT',{maximumFractionDigits:6})+' '+corrente.um:'—'}</td>
       <td data-label="Prezzo listino" className="ap-num">{corrente?formatPrice(corrente.listino)+' '+corrente.valuta:'—'}
        {attuale&&<small className="ap-muted block">Listino {annoListino}</small>}
       </td>
       <td data-label="Condizione" className="ap-sales-condition">{condizione||'—'}
        {attuale&&<small className="ap-muted block">{attuale.fonte==='standard'?'Sconto cliente':priceSource(attuale.fonte)}</small>}
       </td>
       <td data-label="Netto unitario" className="ap-num"><strong>{corrente?formatPrice(corrente.netto)+' '+corrente.valuta:'—'}</strong></td>
       <td data-label="Importo" className="ap-num">{corrente?decimal(corrente.importo)+' '+corrente.valuta:'—'}</td>
       <td data-label="Variazione" className="ap-num" data-tooltip={confronto==='—'?'Confronto non disponibile':'Variazione rispetto '+riferimento}>
        <VariazioneVendita valore={confronto}/>
       </td>
      </tr>
      {visibili.map((h,i)=><tr key={offset+i}>
      <td><strong>{dateIt(h.data_ordine)}</strong><small className="ap-muted block">N. {h.numero}{h.stato==='storico_non_classificato'?' · Archivio':''}</small></td>
      <td data-label="Qtà ordinata">{Number(h.quantita).toLocaleString('it-IT',{maximumFractionDigits:6})} {h.um}</td>
      <td data-label="Prezzo listino" className="ap-num">{formatPrice(h.listino_unitario)} {h.valuta}</td>
      <td data-label="Condizione">{scontoRigaStorica(h)}</td>
      <td data-label="Netto unitario" className="ap-num"><strong>{formatPrice(h.netto_unitario)} {h.valuta}</strong></td>
      <td data-label="Importo" className="ap-num">{decimal(h.importo)} {h.valuta}</td>
      <td data-label="Variazione" className="ap-num" data-tooltip={suggerimentoVariazione}>
       <VariazioneVendita valore={variazioneVendita(h,originale?h.precedente??undefined:data.dati[i+1])}/>
      </td>
     </tr>)}</tbody>
    </table>
  </div>
  {!corrente&&<small role="status" className="ap-muted">Prezzo dell’ordine corrente in attesa di calcolo. Verifica i dati dell’ordine.</small>}
  {!visibili.length&&<p role="status">{originale?'Nessun’altra vendita':'Nessuna vendita'} di questo articolo al cliente nel periodo selezionato.</p>}
  {(offset>0||altre)&&<div className="ap-actions">
   <button type="button" className="ap-secondary" disabled={!offset} onClick={()=>vaiA(offset-venditePerPagina)}>Precedente</button>
   <span>Pagina {offset/venditePerPagina+1}</span>
   <button type="button" className="ap-secondary" disabled={!altre} onClick={()=>vaiA(offset+venditePerPagina)}>Successiva</button>
  </div>}
  {!!data.dati.length&&<small className="ap-muted">
   {confronto!=='—'&&<>Variazione dell’ordine corrente rispetto {riferimento}. </>}
   Ogni vendita è confrontata con la precedente. Il trattino indica che manca un netto confrontabile nella stessa valuta e unità di misura.
   {archivio?' Le righe “Archivio” provengono da ordini con stato da verificare.':''}
  </small>}
 </>
}

export function ArticleHistory({request,q,cliente,articolo,attuale,ambitoFisso}:{ambitoFisso?:'cliente'|'mandante';attuale?:{netto:number;um:string};request:Request;q:string;cliente:string;articolo:string}){
 const [scelta,setAmbito]=useState('cliente'),[confronto,setConfronto]=useState('articolo'),[offset,setOffset]=useState(0)
 const ambito=ambitoFisso??scelta
 const {data,error}=useRead<{dati:Hist[];altre:boolean}>(request,'/api/storico-articolo'+q+'&cliente='+encodeURIComponent(cliente)+'&articolo='+encodeURIComponent(articolo)+'&ambito='+ambito+'&confronto='+confronto+'&offset='+offset)
 const pages=data&&<div className="ap-actions"><button className="ap-secondary" disabled={!offset} onClick={()=>setOffset(Math.max(0,offset-50))}>Precedente</button><button className="ap-secondary" disabled={!data.altre} onClick={()=>setOffset(offset+50)}>Successiva</button></div>
 return <>{!ambitoFisso&&<div className="ap-consult-filters"><fieldset><legend>Ambito</legend>{[['cliente','Cliente attuale'],['mandante','Tutti i clienti del mandante']].map(([v,t])=><button key={v} className={ambito===v?'ap-primary':'ap-secondary'} aria-pressed={ambito===v} onClick={()=>{setAmbito(v);setOffset(0)}}>{t}</button>)}</fieldset><fieldset><legend>Confronto</legend>{[['articolo','Stesso articolo'],['famiglia','Altri articoli della famiglia']].map(([v,t])=><button key={v} className={confronto===v?'ap-primary':'ap-secondary'} aria-pressed={confronto===v} onClick={()=>{setConfronto(v);setOffset(0)}}>{t}</button>)}</fieldset></div>}
 {!data?<Loading error={error}/>:<>{pages}{!data.dati.length?<p>Nessun ordine storico corrispondente. Il confronto per famiglia richiede una famiglia associata a catalogo.</p>:<div className="ap-scroll"><table className="ap-table"><thead><tr>{['Data / ordine','Articolo',...(ambito==='mandante'?['Cliente']:[]),'Q.tà','Listino','Sconti','Netto unit.','Importo storico',...(confronto==='articolo'&&attuale?['Variazione']:[])].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.dati.map((h,i)=><tr key={i}><td>{dateIt(h.data_ordine)}<small className="ap-muted block">{h.numero}</small></td><td><strong>{h.codice_snapshot}</strong><small className="ap-muted block">{h.descrizione_snapshot}</small></td>{ambito==='mandante'&&<td>{h.cliente_nome??'—'}</td>}<td>{Number(h.quantita)} {h.um}</td><td className="ap-num">{decimal(h.listino_unitario,3)}</td><td>{scontoRigaStorica(h)}</td><td className="ap-num">{formatPrice(h.netto_unitario)} {h.valuta}</td>
 <td className="ap-num">{decimal(h.importo)} {h.valuta}</td>
 {confronto==='articolo'&&attuale&&<td className="ap-num">{variazione(attuale,h)}</td>}</tr>)}</tbody></table></div>}{pages}</>}
 <small className="ap-muted">{attuale&&confronto==='articolo'?'Variazione del netto della bozza ('+decimal(attuale.netto,3)+' € / '+attuale.um+') rispetto al netto storico, a parità di valuta e unità di misura. ':''}Importi originali. Escluse le nuove bozze.</small></>
}
export function ArticlePrices({request,q,cliente,articolo,anno}:{request:Request;q:string;cliente:string;articolo:string;anno:number}){
 const {data,error}=useRead<Listini>(request,'/api/listini-articolo'+q+'&articolo='+encodeURIComponent(articolo)+(cliente?'&cliente='+encodeURIComponent(cliente):''))
 if(!data)return <Loading error={error}/>
 return <><div><strong>{data.codice} · {data.descrizione}</strong><p className="ap-muted">{data.famiglia??'Famiglia non definita'}</p></div><div className="ap-scroll"><table className="ap-table"><thead><tr><th>Anno listino</th><th>Prezzo unitario</th><th>UM</th></tr></thead><tbody>{data.listini.map(l=><tr key={l.anno} className={l.anno===anno?'ap-active-row':''}><td>{l.anno}{l.anno===anno?' · selezionato':''}</td><td>{decimal(l.prezzo,3)} €</td><td>{l.um}</td></tr>)}</tbody></table>{!data.listini.length&&<p>Nessun listino disponibile.</p>}</div>
 {data.generali&&<p>Sconto generale riga: <strong>{decimal(data.generali.sconto_riga)}%</strong> · testata: <strong>{decimal(data.generali.sconto_testata)}%</strong></p>}
 {!!data.fasce?.length&&<div><strong>Particolarità cliente / articolo</strong>{data.fasce.map(f=><p key={f.soglia}>Da {decimal(f.soglia,3)} · {f.tipo==='netto'?decimal(f.valore,3)+' € netti':decimal(f.valore)+'% '+(f.tipo==='extra'?'extra':'sul listino')}</p>)}</div>}
 <strong>Condizioni registrate per articolo e famiglia</strong>{!data.condizioni.length?<p>Nessuna altra condizione.</p>:<div className="ap-scroll"><table className="ap-table"><thead><tr><th>Condizione</th><th>Valore</th><th>Ambito</th><th>Validità</th><th>Soglia</th></tr></thead><tbody>{data.condizioni.slice(0,100).map(c=><tr key={c.id}><td>{labels[c.tipo]??c.tipo}</td><td>{valueLabel(c.tipo,c.valore)}</td><td>{c.ambito}</td><td>{c.dal?dateIt(c.dal):'—'} / {c.al?dateIt(c.al):'—'}</td><td>{c.soglia??'—'}</td></tr>)}</tbody></table>{data.condizioni.length>100&&<p>Prime 100 regole visualizzate.</p>}</div>}<small className="ap-muted">Consultazione non modificabile. Le regole possono essere scadute o non applicabili: fa fede il calcolo verificato della bozza.</small></>
}
export function CustomerActivity({request,q,cliente,anno}:{request:Request;q:string;cliente:string;anno:number}){
 const [year,setYear]=useState(anno>=2000&&anno<=2100?anno:new Date().getFullYear())
 const {data,error}=useRead<Activity>(request,'/api/storico-cliente'+q+'&cliente='+encodeURIComponent(cliente)+'&anno='+year)
 return <><div className="ap-consult-filters"><fieldset><legend>Anno di consultazione</legend><button className="ap-secondary" disabled={year<=2000} onClick={()=>setYear(y=>y-1)}>← {year-1}</button><strong>{year}</strong><button className="ap-secondary" disabled={year>=2100} onClick={()=>setYear(y=>y+1)}>{year+1} →</button></fieldset></div>
 {!data?<Loading error={error}/>:<><strong>Documenti di fatturazione · riepilogo annuale</strong>{data.fatture===null?<p className="ap-muted">Consultazione fatture non abilitata.</p>:!data.fatture.length?<p>Nessun documento di fatturazione nell’anno.</p>:<div className="ap-scroll"><table className="ap-table"><thead><tr><th>Natura</th><th>Verifica</th><th>Documenti</th><th>Imponibile registrato</th></tr></thead><tbody>{data.fatture.map((f,i)=><tr key={i}><td>{labels[f.natura]??f.natura}</td><td>{f.verificato?'Verificato':'Da verificare'}</td><td>{f.documenti}</td><td className="ap-num">{decimal(f.imponibile)} {f.valuta}</td></tr>)}</tbody></table></div>}
 <small className="ap-muted">Importi raggruppati per natura, valuta e stato di verifica.</small>
 <strong>Ordini storici dell’anno</strong>{data.ordini===null?<p>Consultazione ordini non abilitata.</p>:!data.ordini.length?<p>Nessun ordine storico nell’anno.</p>:<div className="ap-scroll"><table className="ap-table"><thead><tr><th>Numero</th><th>Data</th><th>Stato</th><th>Imponibile</th></tr></thead><tbody>{data.ordini.map((o,i)=><tr key={i}><td>{o.numero}</td><td>{dateIt(o.data_ordine)}</td><td>{o.stato.replaceAll('_',' ')}</td><td className="ap-num">{decimal(o.imponibile)} {o.valuta}</td></tr>)}</tbody></table>{data.altre_ordini&&<p>Ultimi 50 ordini nell’anno.</p>}</div>}</>}
 </>
}
