import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Download, FileText, Mail, Plus, Tags } from 'lucide-react'
import { Compose, type BozzaMail } from './Email'
import PromoEditor from './PromoEditor'
import {
  esiti,
  nuovaCampagna,
  priorita,
  stato,
  type Campagna,
  type Report,
  type Scheda,
  type Testata,
} from './lib/campagne'
import { money, dateIt } from './lib/order-entry'
import { esportaPromo, scaricaModello } from './lib/promo-excel'
import { volantino } from './lib/promo-pdf'
import { postRepo, urlRepo, type Allegato, type RequestApp } from './lib/documenti'
import type { Mandante } from './lib/mandanti'
import type { Contatto } from './lib/anagrafiche'
import './promo.css'
type Props = { bozze: Map<string, BozzaMail>; mandante: Mandante; request: RequestApp; lock: (v: boolean) => void }
const err = (e: unknown) => (e instanceof Error ? e.message : 'Operazione non riuscita')
function Stato({ c }: { c: Testata }) {
  const s = stato(c)
  return <span className={'ap-tag ' + (s === 'In corso' ? 'ap-tag-green' : '')}>{s}</span>
}
const url = (m: Mandante) => '/api/campagne?mandante=' + m.id
function dati(c: Scheda): Campagna {
  const { id, nome, revisione, dal, al, anno, stato, documento, provvigione } = c
  return {
    id,
    nome,
    revisione,
    dal,
    al,
    anno,
    stato,
    documento,
    provvigione,
    righe: c.righe.map(({ codice, tipo, soglia, valore, listino }) => ({ codice, tipo, soglia, valore, listino })),
  }
}
function Risultati({ report: r, c }: { report: Report; c: Scheda }) {
  const v = r.risultati
  return (
    <>
      <div className="ap-kpis">
        {[
          ['Vendite nel periodo', money(v.importo), v.ordini + ' ordini · ' + v.clienti + ' clienti'],
          ['Periodo precedente', money(v.precedente), 'Differenza ' + money(v.importo - v.precedente)],
          [
            'Provvigione stimata',
            v.stima == null ? '—' : money(v.stima),
            c.provvigione == null
              ? 'Imposta la percentuale nella campagna'
              : c.provvigione + '% sulle vendite nel periodo',
          ],
          ['Righe promo in bozza', money(v.valore_bozze), v.bozze + ' bozze · ultima revisione'],
        ].map(([label, value, info]) => (
          <div key={label} className="ap-kpi">
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{info}</small>
          </div>
        ))}
      </div>
      <div className="ap-panel p-4 space-y-3">
        <strong>
          {v.inviate} email accettate · {v.simulate} simulate
        </strong>
        <p>
          Vendite degli articoli inclusi nella campagna dal {dateIt(c.dal)} al {dateIt(c.al)}, confrontate con i giorni
          immediatamente precedenti di pari durata. Il periodo in corso può essere parziale.
        </p>
        <p className="ap-muted">
          Somma delle righe in euro su ordini inoltrati e storico non classificato, prima dello sconto di testata.
          Include anche vendite a condizioni diverse. La provvigione è una simulazione commerciale. Nelle bozze contano
          solo le righe con questa promo applicata, separatamente dal venduto.
        </p>
      </div>
    </>
  )
}
function Dettaglio({
  c,
  mandante: m,
  request,
  lock,
  bozze,
  back,
  edit,
  canEdit,
}: Props & { c: Scheda; back: () => void; edit: () => void; canEdit: boolean }) {
  const [tab, go] = useState('Articoli'),
    [report, show] = useState<Report>(),
    [tick, refresh] = useState(0)
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [term, search] = useState(''),
    [segment, filter] = useState('Tutti')
  const [ids, pick] = useState<string[]>([]),
    [esito, choose] = useState<string>(esiti[0]),
    [selezione, include] = useState(() => c.righe.map(() => true))
  const keyMail = m.id + ':' + c.id + ':' + c.revisione
  const [mail, compose] = useState<Map<string, BozzaMail>>(),
    [locked, block] = useState(false)
  const path = url(m) + '&id=' + c.id
  const scrivi = m.scrivi_clienti && m.attiva
  useEffect(() => {
    if (!m.ordini) return
    let alive = true
    void request<Report>(path + '&report=1')
      .then((r) => {
        if (alive) show(r)
      })
      .catch((e) => {
        if (alive) fail(err(e))
      })
    return () => {
      alive = false
    }
  }, [request, path, tick, m.ordini])
  useEffect(() => {
    if (!mail) lock(busy)
    return () => {
      if (!mail) lock(false)
    }
  }, [lock, busy, mail])
  const clienti = report?.clienti ?? [],
    scelti = clienti.filter((x) => ids.includes(x.id))
  const visibili = clienti.filter(
    (x) =>
      (segment === 'Tutti' || (segment === 'Da contattare' ? !x.contatti && !x.invii : priorita(x) === segment)) &&
      [x.codice, x.zona, x.nome].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
  )
  const righe = c.righe.filter((_, i) => selezione[i])
  const personalizza = scelti.length === 1 ? scelti[0].nome : ''
  async function allegato() {
    const f = await request<Allegato>(urlRepo(m.id) + '&id=' + c.documento)
    return new File([Uint8Array.from(atob(f.content), (s) => s.charCodeAt(0))], f.filename)
  }
  async function run(fn: () => Promise<void>) {
    wait(true)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(err(e))
    } finally {
      wait(false)
    }
  }
  function prepara() {
    void run(async () => {
      if (!scelti.length || scelti.length > 20) throw Error('Scegli da 1 a 20 clienti.')
      const people = await Promise.all(
        scelti.map(async (x) => {
          const a = await request<{ email: string; email_referenti: Contatto[] }>(
            '/api/clienti/' + x.id + '?mandante=' + m.id,
          )
          return {
            id: x.id,
            name: x.nome,
            email: a.email,
            contatti: [...(a.email ? [{ nome: 'Principale', email: a.email }] : []), ...(a.email_referenti ?? [])],
          }
        }),
      )
      // L'allegato iniziale è comune ai destinatari. I PDF nominativi sono scaricabili separatamente.
      const files = c.documento
        ? [await allegato()]
        : [
            new File([volantino(c, m.nome, '', righe).output('arraybuffer')], 'Volantino.pdf', {
              type: 'application/pdf',
            }),
          ]
      bozze.set(keyMail, {
        people,
        files,
        subject: c.nome + ' · ' + m.nome,
        body:
          'Buongiorno,\n\nin allegato le nostre proposte valide dal ' +
          dateIt(c.dal) +
          ' al ' +
          dateIt(c.al) +
          '.\n\nCordiali saluti',
      })
      compose(bozze)
    })
  }
  if (mail)
    return (
      <div className="ap-work">
        <div className="ap-actions">
          <button
            className="ap-secondary"
            disabled={locked}
            onClick={() => {
              if (window.confirm('Tornare alla campagna? Gli invii interrotti restano disponibili nella sessione.')) {
                if (!bozze.get(keyMail)?.sospesi?.length && !bozze.get(keyMail)?.risultati?.length) bozze.delete(keyMail)
                compose(undefined)
                refresh((n) => n + 1)
              }
            }}
          >
            <ArrowLeft size={16} />
            Campagna
          </button>
          <strong>{c.nome}</strong>
        </div>
        <div className="ap-panel p-4">
          <Compose
            request={request}
            mandante={m.id}
            ditte={[m]}
            nome={m.nome}
            lock={lock}
            onBusy={block}
            archivioBozze={mail}
            campagna={c.id}
            revisionePromo={c.revisione}
          />
        </div>
      </div>
    )
  return (
    <div className="ap-work ap-promo">
      <div className="ap-page-heading">
        <div>
          <button className="ap-back" disabled={busy} onClick={back}>
            <ArrowLeft size={15} />
            Tutte le campagne
          </button>
          <h1>
            {c.nome} <Stato c={c} />
          </h1>
          <p>
            {m.nome} · {dateIt(c.dal)} – {dateIt(c.al)} · Listino {c.anno} · Rev. {c.revisione}
          </p>
        </div>
        <div className="ap-actions">
          <button className="ap-secondary" onClick={() => esportaPromo(m, c.righe, c.anno)}>
            <Download size={15} />
            Excel
          </button>
          {canEdit && (
            <button className="ap-primary" disabled={busy} onClick={edit}>
              Modifica campagna
            </button>
          )}
        </div>
      </div>
      <div className="promo-tabs">
        {['Articoli', 'Volantino', ...(m.ordini ? ['Clienti e invii', 'Registro', 'Risultati'] : [])].map((label) => (
          <button key={label} disabled={busy} aria-pressed={tab === label} onClick={() => go(label)}>
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="ap-error">
          {error}
        </p>
      )}
      {tab === 'Articoli' || tab === 'Volantino' ? (
        <>
          {tab === 'Volantino' && (
            <div className="ap-panel p-4 space-y-3">
              <h2 className="font-semibold">
                {c.file ? 'Documento collegato · ' + c.file : 'Genera un volantino dai prezzi salvati'}
              </h2>
              {c.documento && (
                <button
                  className="ap-secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const f = await allegato(),
                        a = document.createElement('a')
                      a.href = URL.createObjectURL(f)
                      a.download = f.name
                      a.click()
                      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
                    })
                  }
                >
                  Scarica documento collegato
                </button>
              )}
              <p>
                Scegli le righe qui sotto. Per personalizzare il PDF seleziona un solo cliente nella scheda Clienti e
                invii.
              </p>
              <div className="ap-actions">
                <button
                  className="ap-primary"
                  disabled={!righe.length}
                  onClick={() => volantino(c, m.nome, personalizza, righe).save('Volantino.pdf')}
                >
                  <FileText size={15} />
                  Crea PDF · {personalizza || 'Generico'} · {righe.length} righe
                </button>
                <button className="ap-text-btn" onClick={() => include(c.righe.map(() => !selezione.every(Boolean)))}>
                  {selezione.every(Boolean) ? 'Deseleziona tutto' : 'Seleziona tutto'}
                </button>
              </div>
            </div>
          )}
          <div className="ap-panel ap-scroll">
            <table className="ap-table">
              <thead>
                <tr>
                  {tab === 'Volantino' && <th>Includi</th>}
                  <th>Articolo</th>
                  <th>Listino</th>
                  <th>Soglia</th>
                  <th>Condizione</th>
                </tr>
              </thead>
              <tbody>
                {c.righe.map((r, j) => (
                  <tr key={j}>
                    {tab === 'Volantino' && (
                      <td>
                        <input
                          aria-label={'Includi ' + r.codice}
                          type="checkbox"
                          checked={selezione[j]}
                          onChange={() => include(selezione.map((v, i) => (i === j ? !v : v)))}
                        />
                      </td>
                    )}
                    <td>
                      <strong>{r.codice}</strong>
                      <small>{r.descrizione}</small>
                    </td>
                    <td>{money(r.listino!, 3)}</td>
                    <td>{r.soglia ? r.soglia.toLocaleString('it-IT') + ' ' + r.um : 'Libera'}</td>
                    <td>
                      <span className="ap-tag ap-tag-green">
                        {r.tipo === 'netto' ? money(r.valore, 3) : 'Extra ' + r.valore + '%'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : !report ? (
        <p className="ap-muted">{error ? 'Dati non disponibili.' : 'Caricamento…'}</p>
      ) : tab === 'Risultati' ? (
        <Risultati c={c} report={report} />
      ) : tab === 'Registro' ? (
        <div className="ap-panel ap-scroll">
          <h2 className="ap-panel-title">Contatti e invii · ultimi 200</h2>
          {report.registro.length ? (
            <table className="ap-table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Cliente</th>
                  <th>Esito</th>
                </tr>
              </thead>
              <tbody>
                {report.registro.map((x) => (
                  <tr key={x.id}>
                    <td>{new Date(x.istante).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}</td>
                    <td>{x.cliente}</td>
                    <td>{x.esito}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="ap-empty">Ancora nessun contatto.</p>
          )}
        </div>
      ) : (
        <section className="ap-panel">
          <div className="ap-panel-head">
            <div className="ap-actions">
              <input
                placeholder="Cliente, codice o zona"
                aria-label="Cerca cliente o zona"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              <select aria-label="Selezione clienti" value={segment} onChange={(e) => filter(e.target.value)}>
                {['Tutti', 'Acquisto diretto', 'Stessa famiglia', 'Da esplorare', 'Da contattare'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <button
                className="ap-text-btn"
                disabled={busy}
                onClick={() => pick(visibili.slice(0, 20).map((x) => x.id))}
              >
                Seleziona primi {Math.min(visibili.length, 20)}
              </button>
              <button className="ap-text-btn" disabled={busy} onClick={() => pick([])}>
                Azzera
              </button>
            </div>
          </div>
          <p className="ap-muted px-4 pb-3">
            Ultimi 24 mesi · prima chi ha acquistato più articoli della campagna, poi chi ha acquistato nella stessa
            famiglia. Le simulazioni non contano come invii reali.
          </p>
          {scrivi && (
            <div className="promo-box">
              <div className="ap-actions">
                <strong>{ids.length} / 20 selezionati</strong>
                <select aria-label="Esito contatto" value={esito} onChange={(e) => choose(e.target.value)}>
                  {esiti.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <button
                  className="ap-secondary"
                  disabled={busy || ids.length !== 1}
                  onClick={() =>
                    void run(async () => {
                      await request(url(m), postRepo({ azione: 'contatto', id: c.id, cliente: ids[0], esito }))
                      refresh((n) => n + 1)
                      go('Registro')
                    })
                  }
                >
                  Registra contatto singolo
                </button>
                {bozze.has(keyMail) ? (
                  <button className="ap-primary" onClick={() => compose(bozze)}>
                    Riprendi bozza email
                  </button>
                ) : (
                  <button
                    className="ap-primary"
                    disabled={
                      busy ||
                      !ids.length ||
                      (!c.documento && !righe.length) ||
                      c.stato !== 'attiva' ||
                      stato(c) === 'Scaduta'
                    }
                    onClick={prepara}
                  >
                    <Mail size={15} />
                    Prepara email
                  </button>
                )}
              </div>
              <small>{scelti.map((x) => x.nome).join(' · ')}</small>
              <p className="ap-muted">
                Per campagne attive o programmate. Allegato comune ·{' '}
                {c.file || 'PDF generico con le ' + righe.length + ' righe selezionate'}. L’invio richiede anteprima e
                conferma.
              </p>
            </div>
          )}
          <div className="ap-scroll">
            <table className="ap-table">
              <thead>
                <tr>
                  <th></th>
                  <th>Cliente</th>
                  <th>Affinità</th>
                  <th>Ultimo acquisto affine</th>
                  <th>Contatti</th>
                  <th>Invii o in verifica</th>
                </tr>
              </thead>
              <tbody>
                {visibili.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={'Seleziona ' + x.codice}
                        checked={ids.includes(x.id)}
                        disabled={busy || (!ids.includes(x.id) && ids.length >= 20)}
                        onChange={() => pick(ids.includes(x.id) ? ids.filter((i) => i !== x.id) : [...ids, x.id])}
                      />
                    </td>
                    <td>
                      {x.nome}
                      <small>
                        {x.codice} · {x.zona}
                      </small>
                    </td>
                    <td>
                      <span className="ap-tag">{priorita(x)}</span>
                    </td>
                    <td>{x.ultima ? dateIt(x.ultima) : '—'}</td>
                    <td>{x.contatti}</td>
                    <td>{x.invii}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibili.length && <p className="ap-empty">Nessun cliente corrispondente.</p>}
          </div>
        </section>
      )}
    </div>
  )
}
export default function Campagne(props: Props) {
  const { mandante: m, request, lock } = props
  const [modelloPronto, avvisa] = useState('')
  const [rows, list] = useState<Testata[]>(),
    [current, select] = useState<Scheda>(),
    [editor, edit] = useState<Campagna>()
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [term, filter] = useState(''),
    [tick, refresh] = useState(0)
  const path = url(m),
    canEdit = m.attiva && m.scrivi_clienti && m.sconto_manuale
  useEffect(() => {
    let alive = true
    void request<{ dati: Testata[] }>(path)
      .then((r) => {
        if (alive) list(r.dati)
      })
      .catch((e) => {
        if (alive) fail(err(e))
      })
    return () => {
      alive = false
    }
  }, [path, request, tick])
  async function open(id: string) {
    wait(true)
    fail('')
    try {
      select(await request<Scheda>(path + '&id=' + id))
    } catch (e) {
      fail(err(e))
    } finally {
      wait(false)
    }
  }
  if (editor)
    return (
      <PromoEditor
        initial={editor}
        file={current?.file ?? null}
        request={request}
        mandante={m}
        lock={lock}
        close={(id) => {
          edit(undefined)
          if (id) {
            select(undefined)
            refresh(tick + 1)
            void open(id)
          }
        }}
      />
    )
  if (current)
    return (
      <Dettaglio
        {...props}
        c={current}
        canEdit={canEdit}
        edit={() => edit(dati(current))}
        back={() => select(undefined)}
      />
    )
  const filtered = rows?.filter((r) => (r.nome + ' ' + stato(r)).toLowerCase().includes(term.trim().toLowerCase()))
  const nuovo = canEdit && (
    <button disabled={busy} className="ap-primary" onClick={() => edit(nuovaCampagna())}>
      <Plus size={16} />
      Nuova campagna
    </button>
  )
  return (
    <div className="ap-work ap-promo">
      <div className="ap-page-heading">
        <div>
          <div className="ap-eyebrow">Area commerciale / {m.nome}</div>
          <h1>Promo e volantini</h1>
          <p>Campagne, condizioni di vendita e contatti della mandante.</p>
        </div>
        {nuovo}
      </div>
      {error && (
        <div role="alert" className="ap-error">
          {error}
        </div>
      )}
      {!rows ? (
        !error && <p>Caricamento…</p>
      ) : !rows.length ? (
        <div className="ap-panel ap-empty">
          <Tags size={34} />
          <h2 className="text-xl font-semibold">Nessuna campagna</h2>
          <p>
            {canEdit
              ? 'Crea una bozza con gli articoli del catalogo oppure importa il modello Excel.'
              : 'Non ci sono ancora campagne per questa mandante.'}
          </p>
          {canEdit && (
            <button
              className="ap-secondary mt-2"
              disabled={busy}
              onClick={async () => {
                wait(true)
                fail('')
                avvisa('')
                try {
                  avvisa(await scaricaModello(request, m, nuovaCampagna().anno))
                } catch (e) {
                  fail(err(e))
                } finally {
                  wait(false)
                }
              }}
            >
              <Download size={16} />
              {busy ? 'Caricamento catalogo…' : 'Scarica modello Excel con tutti i codici'}
            </button>
          )}
          {canEdit && (
            <p role="status" className="ap-muted mt-2">
              {modelloPronto || 'Il modello usa il listino dell’anno corrente. Per cambiare anno, apri Nuova campagna.'}
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="ap-kpis">
            {['In corso', 'Programmata', 'Bozza', 'Scaduta'].map((s) => (
              <button key={s} className="ap-kpi" onClick={() => filter(term === s ? '' : s)}>
                <span>{s}</span>
                <strong>{rows.filter((x) => stato(x) === s).length}</strong>
              </button>
            ))}
          </div>
          <div className="ap-panel">
            <div className="ap-panel-head">
              <strong>Campagne · {filtered?.length}</strong>
              <input
                aria-label="Cerca campagne"
                placeholder="Nome o stato"
                value={term}
                onChange={(e) => filter(e.target.value)}
              />
            </div>
            <div className="ap-scroll">
              <table className="ap-table">
                <thead>
                  <tr>
                    <th>Campagna</th>
                    <th>Stato</th>
                    <th>Validità</th>
                    <th>Righe</th>
                    <th>Listino</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered?.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <button className="ap-text-btn" disabled={busy} onClick={() => void open(c.id)}>
                          {c.nome}
                          <ArrowUpRight size={14} />
                        </button>
                        {c.file && <small>{c.file}</small>}
                      </td>
                      <td>
                        <Stato c={c} />
                      </td>
                      <td>
                        {dateIt(c.dal)} – {dateIt(c.al)}
                      </td>
                      <td>{c.n}</td>
                      <td>{c.anno}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
