import { useState } from 'react'
import { useRead } from '../hooks/useRead'
import { dateIt } from '../lib/order-entry'
import { scontoRigaStorica } from '../lib/storico'

const viste = { vendite: 'Vendite', inseriti: 'Ordini non inoltrati', bozze: 'Bozze salvate' }
type Vista = keyof typeof viste
type Periodo = { dal: string; al: string }
type Riga = {
  data: string
  numero: string
  stato: string
  valuta: string
  codice_cliente: string
  ragione_sociale: string
  quantita: number
  um: string
  listino_unitario: number
  netto_unitario: number
  importo: number
  sconti_sequenza: number[]
  condizione: string | null
  indice: number
}
type Dati = Periodo & {
  clienti: number
  documenti: number
  righe: number
  da_verificare: number
  dati: Riga[]
  totali: { um: string; valuta: string; quantita: number; importo: number }[]
  conteggi: Partial<Record<Vista, number>>
}
type Props = {
  request: <T>(path: string, init?: RequestInit) => Promise<T>
  q: string
  articolo: string
  cliente?: string
}
const stati: Record<string, string> = {
  inoltrato: 'Inoltrato',
  storico_non_classificato: 'Archivio',
  bozza: 'Bozza',
  da_inoltrare: 'Da inoltrare',
  bozza_salvata: 'Bozza salvata',
}
const numero = (v: number, decimali = 0) =>
  v.toLocaleString('it-IT', { minimumFractionDigits: decimali, maximumFractionDigits: 6 })

export default function MovimentiArticolo({ request, q, articolo, cliente }: Props) {
  const [vista, scegli] = useState<Vista>('vendite')
  const [periodo, applica] = useState<Periodo>(),
    [date, cambia] = useState<Periodo>()
  const [posizione, pagina] = useState({ base: '', offset: 0 })
  const base =
    '/api/movimenti-articolo' +
    q +
    '&' +
    new URLSearchParams({ articolo, vista, ...periodo, ...(cliente ? { cliente } : {}) })
  const offset = posizione.base === base ? posizione.offset : 0
  const { data, error } = useRead<Dati>(request, base + '&offset=' + offset)
  const valori = date ?? periodo ?? { dal: data?.dal ?? '', al: data?.al ?? '' }
  return (
    <section className="ap-movimenti" aria-label="Movimenti dell’articolo">
      <form
        className="ap-periodo"
        onSubmit={(e) => {
          e.preventDefault()
          applica(valori)
          cambia(undefined)
          pagina({ base: '', offset: 0 })
        }}
      >
        <label className="ap-label">
          Dal
          <input
            type="date"
            required
            value={valori.dal}
            max={valori.al}
            onChange={(e) => cambia({ ...valori, dal: e.target.value })}
          />
        </label>
        <label className="ap-label">
          Al
          <input
            type="date"
            required
            value={valori.al}
            min={valori.dal}
            onChange={(e) => cambia({ ...valori, al: e.target.value })}
          />
        </label>
        <button className="ap-secondary" type="submit">
          Applica periodo
        </button>
        <button
          className="ap-text-btn"
          type="button"
          onClick={() => {
            applica(undefined)
            cambia(undefined)
            pagina({ base: '', offset: 0 })
          }}
        >
          Ultimi 24 mesi
        </button>
      </form>
      <div className="ap-direction" role="group" aria-label="Documenti del periodo">
        {(Object.keys(viste) as Vista[]).map((v) => (
          <button
            type="button"
            key={v}
            className="ap-folder"
            aria-pressed={vista === v}
            onClick={() => {
              scegli(v)
              pagina({ base: '', offset: 0 })
            }}
          >
            {viste[v]}
            {data ? ' (' + (data.conteggi[v] ?? 0) + ')' : ''}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="ap-error">
          {error}
        </p>
      ) : !data ? (
        <p role="status">Calcolo dei movimenti…</p>
      ) : (
        <>
          <div className="ap-mov-summary" role="status">
            <div>
              <small>
                {dateIt(data.dal)} – {dateIt(data.al)}
              </small>
              <strong>
                {data.documenti}{' '}
                {vista === 'bozze'
                  ? data.documenti === 1
                    ? 'bozza'
                    : 'bozze'
                  : data.documenti === 1
                    ? 'ordine'
                    : 'ordini'}{' '}
                · {data.clienti} {data.clienti === 1 ? 'cliente' : 'clienti'}
              </strong>
            </div>
            {data.totali.map((t) => (
              <div key={JSON.stringify([t.um, t.valuta])}>
                <small>Quantità e importo righe</small>
                <strong>
                  {numero(t.quantita)} {t.um} · {numero(t.importo, 2)} {t.valuta}
                </strong>
              </div>
            ))}
          </div>
          {data.da_verificare > 0 && (
            <small className="ap-muted">
              Il totale include {data.da_verificare} {data.da_verificare === 1 ? 'ordine' : 'ordini'} di archivio con
              stato da verificare.
            </small>
          )}
          {vista !== 'vendite' && (
            <small className="ap-muted">
              Questi documenti sono esclusi dalle vendite.
              {vista === 'bozze' ? ' È riportata solo l’ultima revisione salvata.' : ''}
            </small>
          )}
          {!data.dati.length ? (
            <p>Nessun movimento per questa selezione.</p>
          ) : (
            <div className="ap-scroll ap-mov-scroll">
              <table className="ap-table ap-sales" aria-label="Dettaglio movimenti dell’articolo">
                <thead>
                  <tr>
                    <th>Data ordine</th>
                    {!cliente && <th>Cliente</th>}
                    <th>Qtà ordinata</th>
                    <th>Listino</th>
                    <th>Sconti</th>
                    <th>Netto unit.</th>
                    <th>Importo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.dati.map((r) => (
                    <tr key={r.indice}>
                      <td>
                        <strong>{dateIt(r.data)}</strong>
                        <small className="ap-muted block">
                          {r.numero} · {stati[r.stato]}
                        </small>
                      </td>
                      {!cliente && (
                        <td data-label="Cliente" className="ap-mov-cliente">
                          {r.ragione_sociale}
                          <small className="ap-muted block">{r.codice_cliente}</small>
                        </td>
                      )}
                      <td data-label="Qtà ordinata">
                        {numero(r.quantita)} {r.um}
                      </td>
                      <td data-label="Listino">
                        {numero(r.listino_unitario, 3)} {r.valuta}
                      </td>
                      <td data-label="Sconti">{r.condizione || scontoRigaStorica(r)}</td>
                      <td data-label="Netto unitario">
                        <strong>
                          {numero(r.netto_unitario, 3)} {r.valuta}
                        </strong>
                      </td>
                      <td data-label="Importo">
                        {numero(r.importo, 2)} {r.valuta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.righe > 50 && (
            <div className="ap-actions">
              <button
                type="button"
                disabled={!offset}
                className="ap-secondary"
                onClick={() => pagina({ base, offset: offset - 50 })}
              >
                Precedente
              </button>
              <span>
                Righe {offset + 1}–{offset + data.dati.length} di {data.righe}
              </span>
              <button
                type="button"
                disabled={offset + 50 >= data.righe}
                className="ap-secondary"
                onClick={() => pagina({ base, offset: offset + 50 })}
              >
                Successiva
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
