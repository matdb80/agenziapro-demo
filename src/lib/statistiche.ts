type Anno={anno:number;al:string;intero:boolean;numero:number;ordinato:Importo;medio:Importo;pezzi:Importo;unitario:Importo;altre_um:boolean;incomplete:boolean}
export type Totali={
 oggi:string;dal:string;al:string;prima_dal:string;prima_al:string;valuta:string;valute:string[]
 ordini:boolean;ordinato:string|null;precedente:string|null;numero:number;numero_prec:number
 attesa:number;valore_attesa:Importo;archivio:number;attivi:number;ultimo:string|null;anni:Anno[]
}
export type Cliente={
 id:string;codice_cliente:string;ragione_sociale:string;provincia:string;numero:number|null;ordinato:number|null
 precedente:number|null;ultimo:string|null;medio:number|null;incomplete:boolean;prezzi:{um:string;prezzo:number}[]
}
export type Report=Totali&{logo?:string|null;bozze?:number;totale:number;dati:Cliente[]}
export type Importo=number|string|null
export type Mese = {
  mese: number; numero: number; numero_prec: number; ordinato: Importo; precedente: Importo
}
export type SchedaStatistica = Report & { mesi: Mese[] }

type Richiesta = <T>(path: string) => Promise<T>

// La pagina video contiene solo 30 clienti. Conservare i filtri già applicati
// e rifiutare l'esportazione se l'elenco cambia durante la lettura delle pagine.
export async function elencoCompleto(request: Richiesta, path: string, visibile: Report) {
  const params = new URLSearchParams(path.split('?')[1])
  params.set('al', visibile.al)
  params.set('limit', '100')
  const dati: Cliente[] = []
  const ids = new Set<string>()
  const errore = 'Elenco cambiato durante la preparazione del PDF. Aggiorna le statistiche e riprova.'
  while (dati.length < visibile.totale) {
    params.set('offset', String(dati.length))
    const r = await request<Report>('/api/statistiche-clienti?' + params)
    if (!r.ordini || r.totale !== visibile.totale || r.valuta !== visibile.valuta ||
      r.al !== visibile.al || r.prima_al !== visibile.prima_al || r.numero !== visibile.numero ||
      r.ordinato !== visibile.ordinato || r.precedente !== visibile.precedente ||
      r.dati.length !== Math.min(100, r.totale - dati.length)) throw Error(errore)
    for (const c of r.dati) {
      if (!c.id || ids.has(c.id)) throw Error(errore)
      ids.add(c.id)
      dati.push(c)
    }
  }
  return { ...visibile, dati }
}
