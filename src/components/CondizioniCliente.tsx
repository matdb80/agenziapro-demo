import {useState} from 'react'
import {useRead} from '../hooks/useRead'
import {money,dateIt} from '../lib/order-entry'
import type {LookupItem} from './OrderLookup'
import {tipi,verificaFasce,type Fascia} from '../lib/fasce'

type Regola={valore:number;tipo:string;famiglia:string|null;promo:boolean;campagna:string|null;soglia:number|null;dal:string|null;al:string|null}
type Articolo={id:string;codice:string;descrizione:string;famiglia:string|null;um:string|null;prezzo:number|null;base:number|null;fasce:Fascia[];regole:Regola[]}
type Risultato={cliente:{codice_cliente:string;ragione_sociale:string;pagamento:string;porto:string;sopra_euro:number|null;sconto_riga:number;sconto_testata:number};totale:number;dati:Articolo[]}
type Props={request:<T>(path:string)=>Promise<T>;mandante:string;cliente:string;giorno:string;anno:number;apri?:(articolo:LookupItem)=>void}
const formato=(n:number)=>n.toLocaleString('it-IT',{maximumFractionDigits:3})
const nome:Record<string,string>={netto:'Netto concordato',minima:'Quantità minima',speciale_pct:'Sconto extra',speciale_netto:'Netto speciale',promo_pct:'Extra promo sul listino',promo_netto:'Netto promo'}
const viste=[['dedicate','Particolarità cliente'],['listino','Listino completo'],['promo','Promozioni']] as const

function Dettaglio({a,sconto,giorno}:{a:Articolo;sconto:number;giorno:string}){
 const problemi=verificaFasce(a.fasce,a.prezzo,sconto,a.regole,giorno)
 return <>
  {a.fasce.map(f=><div key={f.soglia}><b>Da {formato(f.soglia)} {a.um}</b> · {tipi[f.tipo]} {f.tipo==='netto'?money(f.valore,3):formato(f.valore)+'%'}
   {problemi.has(f.soglia)&&<small className="ap-warning block">Da verificare · {problemi.get(f.soglia)}</small>}</div>)}
  {a.regole.map((r,i)=><div key={i}>
    {r.promo&&<span className="ap-tag ap-tag-green">{r.campagna||'Promo'}</span>} {nome[r.tipo]} <b>{r.tipo==='minima'?formato(r.valore)+' '+(a.um??''):r.tipo.endsWith('_pct')?formato(r.valore)+'%':money(r.valore,3)}</b>
    {r.soglia!==null&&<> da {formato(r.soglia)} {a.um}</>}
    <small className="ap-muted block">{r.famiglia?'Famiglia '+r.famiglia:'Articolo'}{r.dal&&' · dal '+dateIt(r.dal)}{r.al&&' · al '+dateIt(r.al)}</small>
  </div>)}
  {!a.regole.length&&!a.fasce.length&&<span className="ap-muted">Condizioni generali</span>}
 </>
}

export default function CondizioniCliente({request,mandante,cliente,giorno,anno,apri}:Props){
 const [vista,cambia]=useState('dedicate'),[q,cerca]=useState(''),[offset,pagina]=useState(0)
 const limit=30
 const {data,error}=useRead<Risultato>(request,'/api/condizioni-cliente?'+new URLSearchParams({
  mandante,cliente,data:giorno,anno:String(anno),vista,q,offset:String(offset),limit:String(limit)
 }))
 const c=data?.cliente
 return <>
  <div className="ap-sales-period"><strong>{c&&c.codice_cliente+' · '+c.ragione_sociale}</strong><span>Validità al {dateIt(giorno)} · Listino {anno}</span></div>
  {c&&<div className="ap-cond-generali">
   <span>Sconto riga <b>{formato(c.sconto_riga)}%</b></span><span>Testata <b>{formato(c.sconto_testata)}%</b></span>
   <span>Pagamento <b>{c.pagamento||'Non indicato'}</b></span>
   {c.porto&&<span>Porto <b>{c.porto}{c.sopra_euro!==null?' sopra '+money(c.sopra_euro):''}</b></span>}
  </div>}
  <div className="ap-cond-filters">
   <input type="search" data-f2="focus" aria-label="Cerca nelle condizioni" placeholder="Codice, descrizione o famiglia" maxLength={100} value={q}
    onChange={e=>{cerca(e.target.value);pagina(0)}}/>
   {!apri&&viste.map(([v,label])=><button type="button" key={v} aria-pressed={vista===v} className={vista===v?'ap-primary':'ap-secondary'} onClick={()=>{cambia(v);pagina(0)}}>{label}</button>)}
  </div>
  {error?<p role="alert" className="ap-error">{error}</p>:!data?<p role="status">Caricamento…</p>:
    !data.totale?<div className="ap-cond-empty" role="status">{q?'Nessun codice corrispondente.':vista==='promo'?'Nessuna promozione attiva alla data dell’ordine.':apri?'Nessuna particolarità attiva per questo cliente. Cerca un articolo per aggiungere una fascia.':vista==='dedicate'?<>Nessuna particolarità attiva per questo cliente alla data dell’ordine. <button className="ap-text-btn" onClick={()=>{cambia('listino');pagina(0)}}>Consulta il listino completo</button></>:'Nessun articolo a catalogo.'}</div>:
    <>
     <div key={vista+offset+q} className="ap-scroll ap-cond-scroll"><table className="ap-table ap-cond">
      <thead><tr><th>Articolo</th><th className="ap-num">Listino</th><th className="ap-num">Netto base</th><th>Condizioni e soglie</th></tr></thead>
      <tbody>{data.dati.map(a=><tr key={a.id}>
       <td><strong>{a.codice}</strong><small className="block">{a.descrizione}</small>
        {apri&&<button type="button" className="ap-text-btn" onClick={()=>apri({id:a.id,code:a.codice,name:a.descrizione})}>Apri fasce</button>}</td>
       <td className="ap-num">{a.prezzo===null?'Mancante':money(a.prezzo,3)}<small className="block">{a.um}</small></td>
       <td className="ap-num">{a.base===null?'—':money(a.base,3)}</td>
       <td><Dettaglio a={a} sconto={data.cliente.sconto_riga} giorno={giorno}/></td>
      </tr>)}</tbody>
     </table></div>
     <div className="ap-actions"><span className="mr-auto">{offset+1}–{offset+data.dati.length} di {data.totale.toLocaleString('it-IT')} articoli</span>
      <button className="ap-secondary" disabled={!offset} onClick={()=>pagina(offset-limit)}>Precedente</button>
      <button className="ap-secondary" disabled={offset+limit>=data.totale} onClick={()=>pagina(offset+limit)}>Successiva</button>
     </div>
    </>}
  <small className="ap-muted">Il netto base include il solo sconto di riga generale. Le soglie, le promozioni e le priorità si verificano in bozza con la quantità ordinata. Lo sconto di testata si applica al totale.</small>
 </>
}
