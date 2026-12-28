import { MAX_RIGHE_BOZZA, nuovaBozza, schemaBozza } from './bozze'

export type RigaStorica = {
  id:string
  articolo_id:string|null
  famiglia?:string|null
  descrizione_famiglia?:string|null
  codice_snapshot:string
  descrizione_snapshot:string
  quantita:string
  um:string
  netto_unitario:string
  importo:string
  listino_unitario:string
  sconti_sequenza:(string|number)[]
}

export function daArchivio(
  ordine:{numero:string; cliente_mandante_id:string; data_ordine?:string; valuta:string},
  righe:RigaStorica[], riordino:boolean
) {
  if (ordine.valuta !== 'EUR') throw Error('Valuta non gestita per le bozze. Originale disponibile in sola lettura.')
  if (!righe.length) throw Error('Ordine senza righe. Impossibile creare la bozza.')
  if (righe.length > MAX_RIGHE_BOZZA)
    throw Error('Ordine di '+righe.length+' righe. Il limite per bozza è '+MAX_RIGHE_BOZZA+'. Nessuna riga copiata.')
  const base=nuovaBozza()
  const risultato=schemaBozza.safeParse({
    ...base,cliente_id:ordine.cliente_mandante_id,
    data_ordine:riordino?base.data_ordine:ordine.data_ordine,
    riferimento:(riordino?'Riordino da ':'Ordine ')+ordine.numero,
    righe:righe.map((r,i)=>{
      if (!r.articolo_id) throw Error('Riga '+(i+1)+' senza articolo collegato. Nessuna riga copiata.')
      // Elimina solo zeri decimali finali. Nessun arrotondamento delle quantità.
      const quantita=String(r.quantita).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
      return {articolo_id:r.articolo_id,quantita,sconto_manuale:null}
    })
  })
  if (!risultato.success) throw Error('Verifica cliente, data, riferimento, articoli e quantità. Nessuna riga copiata.')
  return risultato.data
}

export function scontiStorici(voci:(string|number)[]){
  return voci.map(v=>Number(v).toLocaleString('it-IT',{maximumFractionDigits:6})+'%').join(' + ')||'—'
}

type PrezzoStorico={valuta:string;um:string;netto_unitario:string|number}

// Confronta i netti originali. Arrotonda solo la percentuale visualizzata.
export function variazioneVendita(vendita:PrezzoStorico,precedente?:PrezzoStorico) {
  if (!precedente || !vendita.valuta || vendita.valuta!==precedente.valuta ||
    !vendita.um || vendita.um!==precedente.um || !String(vendita.netto_unitario??'').trim()) return '—'
  const prima=Number(precedente.netto_unitario), dopo=Number(vendita.netto_unitario)
  if (!Number.isFinite(prima) || prima<=0 || !Number.isFinite(dopo) || dopo<0) return '—'
  return ((dopo-prima)/prima).toLocaleString('it-IT',{
    style:'percent',signDisplay:'exceptZero',minimumFractionDigits:2,maximumFractionDigits:2
  })
}

// La consultazione estesa confronta ancora la bozza in euro con lo storico.
export function variazione(attuale:{netto:number;um:string}|undefined,storico:PrezzoStorico) {
  if (!attuale) return '—'
  return variazioneVendita({valuta:'EUR',um:attuale.um,netto_unitario:attuale.netto},storico)
}

// Se l'archivio conserva solo listino e netto, evidenzia la differenza.
// Non ricostruire una sequenza commerciale assente dal documento originale.
export function scontoRigaStorica(r:{
 sconti_sequenza:(string|number)[];listino_unitario:string|number;netto_unitario:string|number
}){
 if(r.sconti_sequenza.length)return scontiStorici(r.sconti_sequenza)
 const listino=Number(r.listino_unitario),netto=Number(r.netto_unitario)
 if(listino>0&&netto>=0&&netto<listino)
  return ((listino-netto)*100/listino).toLocaleString('it-IT',{maximumFractionDigits:3})+'% (calcolato)'
 return '—'
}
