import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileSpreadsheet, FileScan, FolderOpen, Plus, Trash2, Check } from 'lucide-react'
import { campagna, type Campagna, type Regola, type Verifica } from './lib/campagne'
import { scaricaModello } from './lib/promo-excel'
import { leggiExcel, campiExcel, condizioni, type Foglio, type Colonne } from './lib/promo-import'
import { daTesto } from './lib/promo-pdf'
import { money } from './lib/order-entry'
import { postRepo, urlRepo, type RequestApp } from './lib/documenti'
import { useUscita } from './lib/uscita'
import ArticleLookup from './components/ArticleLookup'
import Repository from './Repository'
import type { Mandante } from './lib/mandanti'

type Props = {
  mandante: Mandante
  request: RequestApp
  initial: Campagna
  file: string | null
  lock: (v: boolean) => void
  close: (id?: string) => void
}
type Doc = { id: string; nome: string }
const empty: Regola = { codice: '', listino: null, tipo: 'netto', valore: 0, soglia: null }
const err = (e: unknown) => (e instanceof Error ? e.message : 'Operazione non riuscita')
function Numero({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | null
  onChange: (n: number | null) => void
}) {
  return (
    <input
      aria-label={label}
      type="number"
      inputMode="decimal"
      step="any"
      min={0}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    />
  )
}
function ColonneMandante({
  foglio,
  disponibili,
  annulla,
  aggiungi,
}: {
  foglio: Foglio
  disponibili: number
  annulla: () => void
  aggiungi: (righe: Regola[]) => void
}) {
  const [colonne, cambia] = useState(foglio.colonne)
  const esito = useMemo(() => {
    try {
      const righe = condizioni(foglio.righe, colonne)
      if (righe.length > disponibili) return { errore: 'Spazio residuo nella campagna per ' + disponibili + ' righe.' }
      return { righe }
    } catch (e) {
      return { errore: err(e) }
    }
  }, [foglio, colonne, disponibili])
  const escluse = Object.keys(foglio.intestazioni).filter((k) => !Object.values(colonne).includes(k))
  return (
    <div className="promo-box space-y-3">
      <strong>Excel della mandante · Verifica le colonne</strong>
      <p className="ap-muted">
        Controlla gli abbinamenti. Se il file usa un solo importo per entrambi i tipi di promo, scegli le colonne Tipo e
        Importo.
      </p>
      <div className="promo-mapping">
        {(Object.keys(campiExcel) as (keyof Colonne)[]).map((k) => (
          <label key={k} className="ap-label">
            {campiExcel[k]}
            <select value={colonne[k]} onChange={(e) => cambia({ ...colonne, [k]: e.target.value })}>
              <option value="">Non usata</option>
              {Object.entries(foglio.intestazioni).map(([col, nome]) => (
                <option key={col} value={col}>
                  {col} · {nome}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {!!escluse.length && (
        <p className="ap-muted">Colonne escluse · {escluse.map((k) => foglio.intestazioni[k]).join(', ')}</p>
      )}
      {esito.errore && (
        <div role="alert" className="ap-error">
          {esito.errore}
        </div>
      )}
      {esito.righe && (
        <div className="text-sm">
          {!colonne.soglia && (
            <p className="ap-warning">Nessuna soglia associata. Le promo varranno per tutte le quantità.</p>
          )}
          {foglio.righe.length > esito.righe.length && (
            <p className="ap-muted">
              Righe senza condizioni nelle colonne scelte · {foglio.righe.length - esito.righe.length}
            </p>
          )}
          {esito.righe.slice(0, 3).map((r, i) => (
            <p key={i}>
              <strong>{r.codice}</strong> ·{' '}
              {r.tipo === 'netto' ? money(r.valore, 3) + ' netti' : r.valore.toLocaleString('it-IT') + ' punti extra'}
              {r.soglia ? ' da ' + r.soglia.toLocaleString('it-IT') : ' per ogni quantità'}
            </p>
          ))}
          {esito.righe.length > 3 && <p>Altre {esito.righe.length - 3} righe</p>}
        </div>
      )}
      <div className="ap-actions">
        <button className="ap-primary" disabled={!esito.righe} onClick={() => esito.righe && aggiungi(esito.righe)}>
          {esito.righe
            ? esito.righe.length === 1
              ? 'Aggiungi 1 riga'
              : 'Aggiungi ' + esito.righe.length + ' righe'
            : 'Aggiungi alla campagna'}
        </button>
        <button className="ap-secondary" onClick={annulla}>
          Annulla importazione
        </button>
      </div>
    </div>
  )
}
export default function PromoEditor({ mandante: m, request, initial, lock, close, file }: Props) {
  const [d, set] = useState(initial),
    [check, verified] = useState<Verifica>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(''),
    [msg, note] = useState('')
  const [repo, open] = useState(false),
    [docs, list] = useState<Doc[]>([]),
    [query, filter] = useState(''),
    [tick, refresh] = useState(0)
  const [scan, showScan] = useState(false),
    [force, ocr] = useState(false),
    [text, read] = useState('')
  const [only, issues] = useState(false)
  const [foglio, mostraFoglio] = useState<Foglio>()
  const excel = useRef<HTMLInputElement>(null),
    pdf = useRef<HTMLInputElement>(null)
  const dirty = d !== initial || !d.revisione
  useEffect(() => {
    lock(busy || dirty)
    const stop = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    if (dirty) window.addEventListener('beforeunload', stop)
    return () => {
      lock(false)
      window.removeEventListener('beforeunload', stop)
    }
  }, [dirty, busy, lock])
  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => {
      void request<{ dati: Doc[] }>(urlRepo(m.id) + '&q=' + encodeURIComponent(query))
        .then((r) => {
          if (alive) list(r.dati)
        })
        .catch((e) => {
          if (alive) fail(err(e))
        })
    }, 200)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [m.id, request, query, tick])
  const patch = (part: Partial<Campagna>) => {
    set({ ...d, ...part })
    verified(undefined)
    fail('')
    note('')
    issues(false)
  }
  function edit(i: number, part: Partial<Regola>) {
    patch({ righe: d.righe.map((r, j) => (i === j ? { ...r, ...part } : r)) })
  }
  function add(rows: Regola[]) {
    if (!rows.length) {
      fail('Nessuna riga riconosciuta. Verifica il testo e correggilo prima di riprovare.')
      return
    }
    if (d.righe.length + rows.length > 500) {
      fail('Massimo 500 righe per campagna.')
      return
    }
    patch({ righe: [...d.righe, ...rows] })
    note(
      (rows.length === 1 ? 'Una riga aggiunta.' : rows.length + ' righe aggiunte.') +
        ' Controlla prezzi, codici e soglie prima di salvare.',
    )
  }
  async function run(fn: () => Promise<void>) {
    wait(true)
    fail('')
    note('')
    try {
      await fn()
    } catch (e) {
      fail(err(e))
      note('')
    } finally {
      wait(false)
    }
  }
  async function validate(salva: boolean, exit?: () => void) {
    if (busy || foglio) return
    const v = campagna.safeParse(d)
    if (!v.success) {
      const path = v.error.issues[0]?.path
      fail(
        path?.[0] === 'righe'
          ? typeof path[1] === 'number'
            ? 'Riga ' + (path[1] + 1) + ' · controlla codice, netto o extra e soglia.'
            : 'Aggiungi almeno un articolo.'
          : 'Controlla il nome, la validità, il listino e la provvigione (0–100%, due decimali).',
      )
      return
    }
    await run(async () => {
      const r = await request<Verifica>(
        '/api/campagne?mandante=' + m.id,
        postRepo({ azione: salva ? 'salva' : 'verifica', dati: v.data }),
      )
      verified(r)
      if (r.salvata) {
        if (exit) exit()
        else close(d.id)
      } else if (!r.ok) fail('Correggi le righe evidenziate. Nessuna modifica salvata.')
      else note('Controlli superati. Verifica lo stato e conferma il salvataggio.')
    })
  }
  useUscita(
    dirty
      ? {
          nome: 'campagna',
          occupato: busy,
          salva: (exit) => {
            if (check?.ok) void validate(true, exit)
            else void validate(false)
          },
          nota: foglio
            ? 'Completa o annulla l’importazione Excel prima di salvare.'
            : check?.ok
              ? 'Il salvataggio conferma lo stato selezionato.'
              : 'Prima del salvataggio devi controllare le righe e confermare la campagna.',
        }
      : null,
  )
  const errors = check?.controlli.filter((x) => x.errore).length ?? 0
  return (
    <div className="ap-work ap-promo">
      <div className="ap-page-heading">
        <div>
          <div className="ap-eyebrow">{m.nome} / Promo e volantini</div>
          <h1>{d.revisione ? 'Modifica campagna' : 'Nuova campagna'}</h1>
        </div>
        <button
          className="ap-secondary"
          disabled={busy}
          onClick={() => {
            if (!dirty || window.confirm('Uscire senza salvare le modifiche?')) close()
          }}
        >
          Annulla
        </button>
      </div>
      <fieldset disabled={busy} className="ap-work min-w-0">
        <section className="ap-panel">
          <h2 className="ap-panel-title">
            <span>1</span> Condizioni della campagna
          </h2>
          <div className="promo-fields">
            <label className="ap-label promo-name">
              Nome della campagna
              <input
                value={d.nome}
                maxLength={120}
                placeholder="Es. Offerte di primavera"
                onChange={(e) => patch({ nome: e.target.value })}
              />
            </label>
            <label className="ap-label">
              Dal
              <input type="date" value={d.dal} onChange={(e) => patch({ dal: e.target.value })} />
            </label>
            <label className="ap-label">
              Al (incluso)
              <input type="date" value={d.al} onChange={(e) => patch({ al: e.target.value })} />
            </label>
            <label className="ap-label">
              Anno listino
              <input
                type="number"
                min={2000}
                max={2100}
                value={d.anno || ''}
                onChange={(e) =>
                  patch({ anno: Number(e.target.value), righe: d.righe.map((r) => ({ ...r, listino: null })) })
                }
              />
            </label>
            <label className="ap-label">
              Provvigione %
              <Numero label="Provvigione %" value={d.provvigione} onChange={(provvigione) => patch({ provvigione })} />
            </label>
            <label className="ap-label">
              Stato
              <select
                aria-label="Stato"
                value={d.stato}
                onChange={(e) => patch({ stato: e.target.value as Campagna['stato'] })}
              >
                <option value="bozza">Bozza</option>
                <option value="attiva">Attiva</option>
                <option value="sospesa">Sospesa</option>
              </select>
            </label>
          </div>
          <p className="ap-muted px-4 pb-4">
            La validità segue la data dell’ordine. Il listino serve al controllo iniziale. Il calcolo usa il listino
            scelto nell’ordine.
          </p>
        </section>
        <section className="ap-panel">
          <div className="ap-panel-title">
            <span>2</span> Articoli e soglie <span className="ap-tag">{d.righe.length} / 500</span>
          </div>
          <div className="p-4 space-y-3">
            <ArticleLookup
              request={request}
              mandante={m.id}
              select={(a) => add([{ ...empty, codice: a.code }])}
              label="Aggiungi dal catalogo"
            />
            <div className="ap-actions">
              <button className="ap-secondary" onClick={() => add([{ ...empty }])}>
                <Plus size={16} />
                Riga
              </button>
              <button
                className="ap-secondary"
                onClick={() =>
                  void run(async () => {
                    note('Preparazione del catalogo…')
                    note(await scaricaModello(request, m, d.anno))
                  })
                }
              >
                <Download size={16} />
                Scarica modello con tutti i codici
              </button>
              <button className="ap-secondary" disabled={!!foglio} onClick={() => excel.current?.click()}>
                <FileSpreadsheet size={16} />
                Importa Excel
              </button>
              <button className="ap-secondary" onClick={() => showScan(!scan)}>
                <FileScan size={16} />
                Leggi PDF
              </button>
              <input
                hidden
                ref={excel}
                type="file"
                accept=".xlsx"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f)
                    void run(async () => {
                      note('Lettura del file Excel…')
                      const dati = await leggiExcel(f, m.id)
                      note('')
                      if (dati.modello) add(condizioni(dati.righe, dati.colonne))
                      else mostraFoglio(dati)
                    })
                }}
              />
            </div>
            <p className="ap-muted">
              Il modello .xlsx riporta il <strong>listino {d.anno || 'della campagna'}</strong> in colonna C. Compila
              solo le righe in promo. Scrivi il <strong>netto unitario</strong> in euro oppure i punti di{' '}
              <strong>sconto extra</strong> (5 porta il 30% al 35%). Il tipo si ricava dalla colonna. In{' '}
              <strong>Da quantità</strong> indica il minimo incluso o lascia vuoto per tutte le quantità. Puoi importare
              anche l’Excel della mandante e verificare le colonne.
            </p>
            {foglio && (
              <ColonneMandante
                foglio={foglio}
                disponibili={500 - d.righe.length}
                annulla={() => mostraFoglio(undefined)}
                aggiungi={(righe) => {
                  add(righe)
                  mostraFoglio(undefined)
                }}
              />
            )}
            {scan && (
              <div className="promo-box space-y-2">
                <strong>Estrai le condizioni del volantino</strong>
                <p className="ap-muted">
                  Lettura locale fino a 12 pagine e 10 MB. Per le scansioni viene usato l’OCR italiano. Controlla il
                  testo e lascia una proposta per riga, ad esempio ABC-01 Da 20 pz 7,30 € oppure ABC-02 Extra 5%.
                </p>
                <div className="ap-actions">
                  <button className="ap-secondary" onClick={() => pdf.current?.click()}>
                    Scegli PDF
                  </button>
                  <label>
                    <input type="checkbox" checked={force} onChange={(e) => ocr(e.target.checked)} /> Forza OCR anche
                    sulle pagine con testo
                  </label>
                </div>
                <input
                  hidden
                  type="file"
                  accept=".pdf"
                  ref={pdf}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f)
                      void run(async () => {
                        read('')
                        const { estrai } = await import('./lib/promo-ocr')
                        read(await estrai(f, force, note))
                        note('Verifica tutti i dati letti. Le righe ambigue possono essere escluse.')
                      })
                  }}
                />
                <textarea
                  className="w-full"
                  aria-label="Testo da verificare"
                  value={text}
                  onChange={(e) => read(e.target.value)}
                  rows={6}
                />
                <button
                  className="ap-secondary"
                  disabled={!daTesto(text).length}
                  onClick={() => {
                    add(daTesto(text))
                    showScan(false)
                  }}
                >
                  Aggiungi {daTesto(text).length} {daTesto(text).length === 1 ? 'proposta' : 'proposte'} da controllare
                </button>
              </div>
            )}
            {errors > 0 && (
              <label>
                <input type="checkbox" checked={only} onChange={(e) => issues(e.target.checked)} /> Mostra solo le{' '}
                {errors} righe da correggere
              </label>
            )}
          </div>
          {d.righe.length > 0 && (
            <div className="ap-scroll promo-rows">
              <table className="ap-table">
                <thead>
                  <tr>
                    {[
                      '#',
                      'Codice',
                      'Listino €',
                      'Tipo promo',
                      'Da quantità',
                      'Netto € / Extra %',
                      'Controllo',
                      '',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.righe.map((r, i) => {
                    const v = check?.controlli[i],
                      n = i + 1
                    if (only && !v?.errore) return null
                    return (
                      <tr key={i} className={v?.errore ? 'promo-bad' : ''}>
                        <td>{n}</td>
                        <td>
                          <input
                            aria-label={'Codice ' + n}
                            value={r.codice}
                            maxLength={120}
                            onChange={(e) => edit(i, { codice: e.target.value, listino: null })}
                          />
                          <small>{v?.descrizione}</small>
                        </td>
                        <td>
                          <Numero
                            label={'Listino ' + n}
                            value={r.listino}
                            onChange={(listino) => edit(i, { listino })}
                          />
                          {v?.prezzo != null && <small>Catalogo {money(v.prezzo, 3)}</small>}
                        </td>
                        <td>
                          <select
                            aria-label={'Tipo ' + n}
                            value={r.tipo}
                            onChange={(e) => edit(i, { tipo: e.target.value as Regola['tipo'] })}
                          >
                            <option value="netto">Netto €</option>
                            <option value="extra">Extra %</option>
                          </select>
                        </td>
                        <td>
                          <Numero label={'Soglia ' + n} value={r.soglia} onChange={(soglia) => edit(i, { soglia })} />
                          <small>{v?.um}</small>
                        </td>
                        <td>
                          <Numero
                            label={(r.tipo === 'netto' ? 'Netto € ' : 'Extra % ') + n}
                            value={r.valore || null}
                            onChange={(valore) => edit(i, { valore: valore ?? 0 })}
                          />
                        </td>
                        <td>
                          {v ? (
                            v.errore || v.conflitto ? (
                              <span className="ap-warning">{v.errore || 'Conflitto in attivazione'}</span>
                            ) : (
                              <>
                                <span className="ap-tag ap-tag-green">Valida</span>
                                {v.esclusi > 0 && (
                                  <small className="ap-warning">
                                    Nessun vantaggio per {v.esclusi} su {v.clienti} clienti con lo sconto di riga.
                                    Verifica finale nell’ordine.
                                  </small>
                                )}
                              </>
                            )
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          <button
                            className="ap-icon-btn"
                            data-tooltip={'Aggiungi una soglia di quantità per la riga '+n}
                            aria-label={'Aggiungi soglia ' + n}
                            onClick={() => add([{ ...r, soglia: null, valore: 0 }])}
                          >
                            <Plus size={16} />
                          </button>
                          <button
                            className="ap-icon-btn"
                            data-tooltip={'Elimina la riga '+n+' dalla promozione'} aria-label={'Elimina riga ' + n}
                            onClick={() => patch({ righe: d.righe.filter((_, j) => i !== j) })}
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="ap-panel">
          <div className="ap-panel-title">
            <span>3</span> Volantino collegato · facoltativo
          </div>
          <div className="p-4 ap-actions">
            <input
              aria-label="Cerca documento"
              placeholder="Cerca nella cartella"
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
            <select
              aria-label="Volantino"
              value={d.documento ?? ''}
              onChange={(e) => patch({ documento: e.target.value || null })}
            >
              <option value="">Nessun documento</option>
              {d.documento && !docs.some((x) => x.id === d.documento) && (
                <option value={d.documento}>{file || 'Documento selezionato'}</option>
              )}
              {docs.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
            <button className="ap-secondary" onClick={() => open(true)}>
              <FolderOpen size={16} />
              Gestisci documenti
            </button>
          </div>
        </section>
      </fieldset>
      {repo && (
        <Repository
          request={request}
          mandante={m.id}
          ditte={[m]}
          close={() => {
            open(false)
            refresh(tick + 1)
          }}
        />
      )}
      <div className="ap-total-bar">
        {error ? (
          <div role="alert" className="ap-error">
            {error}
          </div>
        ) : (
          <span role="status" className="ap-muted">
            {msg ||
              (d.stato === 'attiva'
                ? 'La conferma applicherà i prezzi agli ordini nel periodo scelto.'
                : 'Nessun prezzo applicato in bozza o sospensione.')}
          </span>
        )}
        <div className="ap-actions">
          <button className="ap-secondary" disabled={busy || !!foglio} onClick={() => void validate(false)}>
            Controlla righe
          </button>
          <button className="ap-primary" disabled={busy || !!foglio || !check?.ok} onClick={() => void validate(true)}>
            <Check size={16} />
            {d.stato === 'attiva' ? 'Salva e attiva' : d.stato === 'sospesa' ? 'Salva e sospendi' : 'Salva bozza'}
          </button>
        </div>
      </div>
    </div>
  )
}
