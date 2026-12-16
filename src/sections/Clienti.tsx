import { useMemo, useState } from 'react'
import type { Cliente, PrezzoNetto, QuantitaMinima, PremioFineAnno, ScontoSpeciale } from '@/types'
import { useStore, haPrivilegio } from '@/lib/store'
import { Bottone, Campo, Conferma, ErroriForm, IntestazionePagina, Modale } from '@/components/comuni'
import { fmtData, fmtValuta, nuovoId } from '@/lib/format'
import { imponibileOrdiniAnnuale, stimaPremio, validaLivelliPremio } from '@/lib/premi'

const PER_PAGINA = 25

function validaCliente(c: Cliente): Record<string, string> {
  const e: Record<string, string> = {}
  if (!c.ragioneSociale.trim()) e.ragioneSociale = 'Manca la ragione sociale del cliente.'
  if (!c.dittaId) e.dittaId = 'Scegli a quale ditta mandante appartiene il cliente.'
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) e.email = 'L\'email non sembra valida.'
  return e
}

/* ---------- Premi a fine anno ---------- */

function PremiFineAnnoCliente({ cliente }: { cliente: Cliente }) {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'clienti.gestisci')
  const [aperto, setAperto] = useState(false)
  const [errori, setErrori] = useState<string[]>([])
  const [pfDittaId, setPfDittaId] = useState('')
  const [pfLivelli, setPfLivelli] = useState<{ obiettivo: string; percentuale: string }[]>([
    { obiettivo: '', percentuale: '' },
  ])
  const [pfNote, setPfNote] = useState('')
  const [anno, setAnno] = useState(() => new Date().getFullYear())
  const anni = [...new Set([anno, new Date().getFullYear(), ...db.ordini
    .filter((o) => o.clienteId === cliente.id && o.stato === 'Inoltrato')
    .map((o) => Number(o.data.slice(0, 4))).filter((a) => Number.isInteger(a) && a > 0)])].sort((a, b) => b - a)

  const aggiornaCliente = (fn: (c: Cliente) => Cliente) =>
    aggiorna((prev) => ({
      ...prev,
      clienti: prev.clienti.map((c) => (c.id === cliente.id ? fn(c) : c)),
    }))

  const salva = () => {
    const err: string[] = []
    if (!pfDittaId) err.push('Scegli la ditta mandante a cui si riferisce il premio.')
    const { err: errLivelli, livelli } = validaLivelliPremio(pfLivelli)
    err.push(...errLivelli)
    setErrori(err)
    if (err.length > 0) return

    const nuovo: PremioFineAnno = {
      id: nuovoId('pfa'),
      dittaId: pfDittaId,
      livelli,
      note: pfNote.trim() || undefined,
    }
    aggiornaCliente((c) => ({ ...c, premiFineAnno: [...c.premiFineAnno, nuovo] }))
    setAperto(false)
    setPfDittaId('')
    setPfLivelli([{ obiettivo: '', percentuale: '' }])
    setPfNote('')
  }

  const nomeDitta = (id: string) => db.ditte.find((d) => d.id === id)?.ragioneSociale ?? id

  const aggiornaLivello = (i: number, campo: 'obiettivo' | 'percentuale', valore: string) => {
    setPfLivelli((prev) => prev.map((l, idx) => (idx === i ? { ...l, [campo]: valore } : l)))
  }

  const aggiungiLivello = () => {
    if (pfLivelli.length < 3) {
      setPfLivelli((prev) => [...prev, { obiettivo: '', percentuale: '' }])
    }
  }

  const rimuoviLivello = (i: number) => {
    setPfLivelli((prev) => prev.filter((_, idx) => idx !== i))
  }

  const calcolaPremio = (p: PremioFineAnno) => {
    const fatturato = imponibileOrdiniAnnuale(cliente.id, p.dittaId, anno, db.ordini)
    return { fatturato, ...stimaPremio(fatturato, p.livelli) }
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-lg font-bold text-primary">Premi a fine anno</h3>
          {!ro && (
            <Bottone
              variante="secondario"
              onClick={() => {
                setAperto(true)
                setErrori([])
                setPfDittaId('')
                setPfLivelli([{ obiettivo: '', percentuale: '' }])
                setPfNote('')
              }}
            >
              + Aggiungi
            </Bottone>
          )}
        </div>
        {cliente.premiFineAnno.length > 0 && (
          <div className="mb-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              Anno di riferimento
              <select className="campo-input w-auto" value={anno} onChange={(e) => setAnno(Number(e.target.value))}>
                {anni.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">Stima demo sugli ordini inoltrati, per data ordine, IVA esclusa. Le soglie configurate sono applicate all’anno selezionato; il fatturato effettivo e le condizioni storiche saranno verificati con l’archivio fatture.</p>
          </div>
        )}
        {cliente.premiFineAnno.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nessun premio a fine anno configurato. Puoi impostare fino a 3 livelli: a un fatturato maggiore corrisponde sempre un premio percentuale maggiore.
          </p>
        ) : (
          <div className="space-y-3">
            {cliente.premiFineAnno.map((p) => {
              const { fatturato, livelloAttivo, premioMaturato, prossimoLivello } = calcolaPremio(p)
              return (
                <div key={p.id} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{nomeDitta(p.dittaId)}</p>
                      {p.note && <p className="text-xs text-muted-foreground mt-1">{p.note}</p>}
                    </div>
                    {!ro && (
                      <button
                        className="font-semibold text-destructive underline text-sm"
                        onClick={() => aggiornaCliente((c) => ({ ...c, premiFineAnno: c.premiFineAnno.filter((x) => x.id !== p.id) }))}
                      >
                        Togli
                      </button>
                    )}
                  </div>

                  <table className="tabella mt-3 text-sm">
                    <thead>
                      <tr>
                        <th>Livello</th>
                        <th>Obiettivo fatturato</th>
                        <th>% premio</th>
                        <th>Stato</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.livelli.map((l, i) => {
                        const raggiunto = fatturato >= l.obiettivoFatturato
                        return (
                          <tr key={i}>
                            <td className="font-semibold">{i + 1}</td>
                            <td>{fmtValuta(l.obiettivoFatturato)}</td>
                            <td className="font-semibold">{l.percentualePremio}%</td>
                            <td>
                              {raggiunto ? (
                                <span className="rounded-full border border-emerald-500 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Raggiunto</span>
                              ) : (
                                <span className="rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">Da raggiungere</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>

                  <div className="mt-3 grid grid-cols-1 gap-2 rounded-md bg-muted p-3 text-sm sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Imponibile ordini {anno}</p>
                      <p className="font-bold text-primary">{fmtValuta(fatturato)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Livello attivo</p>
                      <p className={`font-bold ${livelloAttivo ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {livelloAttivo ? `Livello ${p.livelli.indexOf(livelloAttivo) + 1} (${livelloAttivo.percentualePremio}%)` : 'Nessuno'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Premio stimato</p>
                      <p className="font-bold text-primary">{fmtValuta(premioMaturato)}</p>
                    </div>
                  </div>
                  {prossimoLivello && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Prossimo livello: {fmtValuta(prossimoLivello.obiettivoFatturato)} ({prossimoLivello.percentualePremio}%) —
                      mancano {fmtValuta(prossimoLivello.obiettivoFatturato - fatturato)}.
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <Modale aperta={aperto} titolo="Nuovo premio a fine anno" onChiudi={() => setAperto(false)}>
        <ErroriForm errori={errori} />
        <div className="space-y-4">
          <Campo label="Ditta mandante" obbligatorio>
            <select className="campo-input" value={pfDittaId} onChange={(e) => setPfDittaId(e.target.value)}>
              <option value="">— Scegli la ditta —</option>
              {db.ditte.filter((d) => d.attiva).map((d) => (
                <option key={d.id} value={d.id}>{d.ragioneSociale}</option>
              ))}
            </select>
          </Campo>

          <div>
            <p className="mb-2 text-sm font-semibold">Livelli del premio</p>
            <p className="mb-3 text-xs text-muted-foreground">
              Definisci fino a 3 livelli. A un fatturato maggiore deve corrispondere sempre una percentuale premio maggiore.
            </p>
            <div className="space-y-3">
              {pfLivelli.map((l, i) => (
                <div key={i} className="flex items-end gap-3 rounded-md border border-border bg-card p-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground text-sm">
                    {i + 1}
                  </div>
                  <Campo label="Obiettivo (€)" obbligatorio>
                    <input
                      className="campo-input"
                      inputMode="decimal"
                      value={l.obiettivo}
                      onChange={(e) => aggiornaLivello(i, 'obiettivo', e.target.value)}
                      placeholder="es. 50000"
                    />
                  </Campo>
                  <Campo label="% premio" obbligatorio>
                    <input
                      className="campo-input"
                      inputMode="decimal"
                      value={l.percentuale}
                      onChange={(e) => aggiornaLivello(i, 'percentuale', e.target.value)}
                      placeholder="es. 2,5"
                    />
                  </Campo>
                  {pfLivelli.length > 1 && (
                    <button
                      type="button"
                      className="mb-2 text-sm font-semibold text-destructive underline"
                      onClick={() => rimuoviLivello(i)}
                    >
                      Togli
                    </button>
                  )}
                </div>
              ))}
            </div>
            {pfLivelli.length < 3 && (
              <button
                type="button"
                className="mt-2 text-sm font-semibold text-primary underline"
                onClick={aggiungiLivello}
              >
                + Aggiungi livello
              </button>
            )}
          </div>

          <Campo label="Note">
            <input
              className="campo-input"
              value={pfNote}
              onChange={(e) => setPfNote(e.target.value)}
              placeholder="Es. Premio riservato ai migliori clienti"
            />
          </Campo>

          <div className="flex justify-end gap-3 pt-2">
            <Bottone variante="secondario" onClick={() => setAperto(false)}>Annulla</Bottone>
            <Bottone onClick={salva}>Salva premio</Bottone>
          </div>
        </div>
      </Modale>
    </div>
  )
}
/* ---------- Regole del cliente: sconti speciali, prezzi netti, quantità minime ---------- */

function RegoleCliente({ cliente }: { cliente: Cliente }) {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'clienti.gestisci')
  const articoliDitta = db.articoli.filter((a) => a.dittaId === cliente.dittaId)
  const famiglie = [...new Set(articoliDitta.map((a) => a.famiglia))]
  const descArt = (codice?: string) => articoliDitta.find((a) => a.codice === codice)?.descrizione ?? '—'

  const [tipo, setTipo] = useState<'sconto' | 'netto' | 'minima'>('sconto')
  const [aperto, setAperto] = useState(false)
  const [errori, setErrori] = useState<string[]>([])
  const [ssTarget, setSsTarget] = useState<'articolo' | 'famiglia'>('articolo')
  const [ssCodice, setSsCodice] = useState('')
  const [ssFamiglia, setSsFamiglia] = useState('')
  const [ssTipo, setSsTipo] = useState<'percentuale' | 'netto'>('percentuale')
  const [ssValore, setSsValore] = useState('')
  const [ssDal, setSsDal] = useState('')
  const [ssAl, setSsAl] = useState('')
  const [senzaScadenza, setSenzaScadenza] = useState(true)

  const aggiornaCliente = (fn: (c: Cliente) => Cliente) =>
    aggiorna((prev) => ({
      ...prev,
      clienti: prev.clienti.map((c) => (c.id === cliente.id ? fn(c) : c)),
    }))

  const apriForm = (t: 'sconto' | 'netto' | 'minima') => {
    setTipo(t)
    setErrori([])
    setSsTarget('articolo'); setSsCodice(''); setSsFamiglia(''); setSsTipo(t === 'netto' ? 'netto' : 'percentuale')
    setSsValore(''); setSsDal(''); setSsAl(''); setSenzaScadenza(true)
    setAperto(true)
  }

  const salva = () => {
    const err: string[] = []
    if (tipo !== 'sconto' || ssTarget === 'articolo') {
      if (!ssCodice) err.push('Scegli l\'articolo su cui vale la regola.')
    }
    if (tipo === 'sconto' && ssTarget === 'famiglia' && !ssFamiglia) err.push('Scegli la famiglia su cui vale lo sconto speciale.')
    const valore = Number(ssValore.replace(',', '.'))
    if (!ssValore || isNaN(valore) || valore <= 0) err.push(tipo === 'minima' ? 'Inserisci la quantità minima (un numero maggiore di zero).' : 'Inserisci il valore (un numero maggiore di zero).')
    if (tipo === 'sconto' && ssTipo === 'percentuale' && valore > 60) err.push('Uno sconto oltre il 60% non è plausibile: controlla il valore.')
    if (!senzaScadenza && ssDal && ssAl && ssDal > ssAl) err.push('La data di inizio validità è dopo la data di fine: controlla le date.')
    setErrori(err)
    if (err.length > 0) return

    if (tipo === 'sconto') {
      const nuovo: ScontoSpeciale = {
        id: nuovoId('ss'), target: ssTarget,
        codiceArticolo: ssTarget === 'articolo' ? ssCodice : undefined,
        famiglia: ssTarget === 'famiglia' ? ssFamiglia : undefined,
        tipo: ssTipo, valore,
        dal: senzaScadenza ? undefined : ssDal || undefined,
        al: senzaScadenza ? undefined : ssAl || undefined,
      }
      aggiornaCliente((c) => ({ ...c, scontiSpeciali: [...c.scontiSpeciali, nuovo] }))
    } else if (tipo === 'netto') {
      const nuovo: PrezzoNetto = {
        id: nuovoId('pn'), codiceArticolo: ssCodice, prezzo: valore,
        dal: senzaScadenza ? undefined : ssDal || undefined,
        al: senzaScadenza ? undefined : ssAl || undefined,
      }
      aggiornaCliente((c) => ({ ...c, prezziNetti: [...c.prezziNetti, nuovo] }))
    } else {
      const nuovo: QuantitaMinima = { id: nuovoId('qm'), codiceArticolo: ssCodice, minima: Math.round(valore) }
      aggiornaCliente((c) => ({ ...c, quantitaMinime: [...c.quantitaMinime.filter((q) => q.codiceArticolo !== ssCodice), nuovo] }))
    }
    setAperto(false)
  }

  const titoli = { sconto: 'Nuovo sconto speciale', netto: 'Nuovo prezzo netto', minima: 'Nuova quantità minima' }

  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-lg font-bold text-primary">Sconti speciali</h3>
          {!ro && <Bottone variante="secondario" onClick={() => apriForm('sconto')}>+ Aggiungi</Bottone>}
        </div>
        {cliente.scontiSpeciali.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessuno sconto speciale: valgono solo lo sconto di riga e quello di testata.</p>
        ) : (
          <table className="tabella bg-card">
            <thead><tr><th>Su</th><th>Tipo</th><th>Valore</th><th>Validità</th>{!ro && <th></th>}</tr></thead>
            <tbody>
              {cliente.scontiSpeciali.map((s) => (
                <tr key={s.id}>
                  <td className="text-sm">
                    {s.target === 'articolo'
                      ? <><span className="font-semibold">{s.codiceArticolo}</span> — {descArt(s.codiceArticolo)}</>
                      : <>Famiglia <span className="font-semibold">{s.famiglia}</span></>}
                  </td>
                  <td className="text-sm">{s.tipo === 'percentuale' ? 'Sconto % aggiuntivo' : 'Prezzo netto'}</td>
                  <td className="font-semibold">{s.tipo === 'percentuale' ? `${s.valore}%` : fmtValuta(s.valore)}</td>
                  <td className="text-sm">{s.dal || s.al ? `dal ${fmtData(s.dal)} al ${fmtData(s.al)}` : 'Senza scadenza'}</td>
                  {!ro && (
                    <td>
                      <button className="font-semibold text-destructive underline" onClick={() => aggiornaCliente((c) => ({ ...c, scontiSpeciali: c.scontiSpeciali.filter((x) => x.id !== s.id) }))}>Togli</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-lg font-bold text-primary">Prezzi netti concordati</h3>
          {!ro && <Bottone variante="secondario" onClick={() => apriForm('netto')}>+ Aggiungi</Bottone>}
        </div>
        {cliente.prezziNetti.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessun prezzo netto: il sistema usa promo e listino.</p>
        ) : (
          <table className="tabella bg-card">
            <thead><tr><th>Articolo</th><th>Prezzo concordato</th><th>Validità</th>{!ro && <th></th>}</tr></thead>
            <tbody>
              {cliente.prezziNetti.map((p) => (
                <tr key={p.id}>
                  <td className="text-sm"><span className="font-semibold">{p.codiceArticolo}</span> — {descArt(p.codiceArticolo)}</td>
                  <td className="font-semibold">{fmtValuta(p.prezzo)}</td>
                  <td className="text-sm">{p.dal || p.al ? `dal ${fmtData(p.dal)} al ${fmtData(p.al)}` : 'Senza scadenza'}</td>
                  {!ro && (
                    <td><button className="font-semibold text-destructive underline" onClick={() => aggiornaCliente((c) => ({ ...c, prezziNetti: c.prezziNetti.filter((x) => x.id !== p.id) }))}>Togli</button></td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-lg font-bold text-primary">Quantità minime d'ordine</h3>
          {!ro && <Bottone variante="secondario" onClick={() => apriForm('minima')}>+ Aggiungi</Bottone>}
        </div>
        {cliente.quantitaMinime.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nessuna quantità minima impostata.</p>
        ) : (
          <table className="tabella bg-card">
            <thead><tr><th>Articolo</th><th>Quantità minima</th>{!ro && <th></th>}</tr></thead>
            <tbody>
              {cliente.quantitaMinime.map((q) => (
                <tr key={q.id}>
                  <td className="text-sm"><span className="font-semibold">{q.codiceArticolo}</span> — {descArt(q.codiceArticolo)}</td>
                  <td className="font-semibold">{q.minima}</td>
                  {!ro && (
                    <td><button className="font-semibold text-destructive underline" onClick={() => aggiornaCliente((c) => ({ ...c, quantitaMinime: c.quantitaMinime.filter((x) => x.id !== q.id) }))}>Togli</button></td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <Modale aperta={aperto} titolo={titoli[tipo]} onChiudi={() => setAperto(false)}>
        <ErroriForm errori={errori} />
        <div className="space-y-4">
          {tipo === 'sconto' && (
            <Campo label="Lo sconto vale su" obbligatorio>
              <div className="flex gap-4">
                <label className="flex items-center gap-2"><input type="radio" checked={ssTarget === 'articolo'} onChange={() => setSsTarget('articolo')} /> Un articolo</label>
                <label className="flex items-center gap-2"><input type="radio" checked={ssTarget === 'famiglia'} onChange={() => setSsTarget('famiglia')} /> Una famiglia</label>
              </div>
            </Campo>
          )}
          {(tipo !== 'sconto' || ssTarget === 'articolo') && (
            <Campo label="Articolo" obbligatorio>
              <select className="campo-input" value={ssCodice} onChange={(e) => setSsCodice(e.target.value)}>
                <option value="">— Scegli l'articolo —</option>
                {articoliDitta.map((a) => (
                  <option key={a.id} value={a.codice}>{a.codice} — {a.descrizione} ({fmtValuta(a.prezzoListino)})</option>
                ))}
              </select>
            </Campo>
          )}
          {tipo === 'sconto' && ssTarget === 'famiglia' && (
            <Campo label="Famiglia" obbligatorio>
              <select className="campo-input" value={ssFamiglia} onChange={(e) => setSsFamiglia(e.target.value)}>
                <option value="">— Scegli la famiglia —</option>
                {famiglie.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </Campo>
          )}
          {tipo === 'sconto' && (
            <Campo label="Tipo di sconto" obbligatorio>
              <div className="flex gap-4">
                <label className="flex items-center gap-2"><input type="radio" checked={ssTipo === 'percentuale'} onChange={() => setSsTipo('percentuale')} /> % aggiuntivo</label>
                <label className="flex items-center gap-2"><input type="radio" checked={ssTipo === 'netto'} onChange={() => setSsTipo('netto')} /> Prezzo netto</label>
              </div>
            </Campo>
          )}
          <Campo
            label={tipo === 'minima' ? 'Quantità minima' : tipo === 'netto' || ssTipo === 'netto' ? 'Prezzo netto (€)' : 'Sconto aggiuntivo (%)'}
            obbligatorio
          >
            <input className="campo-input" inputMode="decimal" value={ssValore} onChange={(e) => setSsValore(e.target.value)} placeholder={tipo === 'minima' ? 'es. 20' : 'es. 10'} />
          </Campo>
          {tipo !== 'minima' && (
            <>
              <label className="flex items-center gap-2 text-base">
                <input type="checkbox" className="h-5 w-5" checked={senzaScadenza} onChange={(e) => setSenzaScadenza(e.target.checked)} />
                Senza scadenza
              </label>
              {!senzaScadenza && (
                <div className="grid grid-cols-2 gap-3">
                  <Campo label="Valido dal">
                    <input type="date" className="campo-input" value={ssDal} onChange={(e) => setSsDal(e.target.value)} />
                  </Campo>
                  <Campo label="Valido al">
                    <input type="date" className="campo-input" value={ssAl} onChange={(e) => setSsAl(e.target.value)} />
                  </Campo>
                </div>
              )}
            </>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <Bottone variante="secondario" onClick={() => setAperto(false)}>Annulla</Bottone>
            <Bottone onClick={salva}>Salva regola</Bottone>
          </div>
        </div>
      </Modale>
    </div>
  )
}

/* ---------- Form anagrafica cliente ---------- */

function FormCliente({ iniziale, onSalva, onAnnulla }: { iniziale: Cliente; onSalva: (c: Cliente) => void; onAnnulla: () => void }) {
  const { db } = useStore()
  const [c, setC] = useState<Cliente>(iniziale)
  const [errori, setErrori] = useState<Record<string, string>>({})
  const set = (k: keyof Cliente, v: string | number | boolean) => setC((p) => ({ ...p, [k]: v }))

  const salva = () => {
    const e = validaCliente(c)
    setErrori(e)
    if (Object.keys(e).length === 0) onSalva(c)
  }

  return (
    <div>
      <ErroriForm errori={Object.values(errori)} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Campo label="Ragione sociale" obbligatorio errore={errori.ragioneSociale}>
          <input className="campo-input" value={c.ragioneSociale} onChange={(e) => set('ragioneSociale', e.target.value)} />
        </Campo>
        <Campo label="Ditta mandante" obbligatorio errore={errori.dittaId} aiuto="Il cliente appartiene a una sola ditta.">
          <select className="campo-input" value={c.dittaId} onChange={(e) => set('dittaId', e.target.value)}>
            <option value="">— Scegli la ditta —</option>
            {db.ditte.filter((d) => d.attiva || d.id === c.dittaId).map((d) => (
              <option key={d.id} value={d.id}>{d.ragioneSociale}</option>
            ))}
          </select>
        </Campo>
        <Campo label="Via e numero civico">
          <input className="campo-input" value={c.via} onChange={(e) => set('via', e.target.value)} />
        </Campo>
        <div className="grid grid-cols-3 gap-2">
          <Campo label="CAP"><input className="campo-input" value={c.cap} onChange={(e) => set('cap', e.target.value)} maxLength={5} /></Campo>
          <Campo label="Città"><input className="campo-input" value={c.citta} onChange={(e) => set('citta', e.target.value)} /></Campo>
          <Campo label="Prov."><input className="campo-input" value={c.provincia} onChange={(e) => set('provincia', e.target.value.toUpperCase())} maxLength={2} /></Campo>
        </div>
        <Campo label="Telefono"><input className="campo-input" value={c.telefono} onChange={(e) => set('telefono', e.target.value)} /></Campo>
        <Campo label="Email" errore={errori.email}><input className="campo-input" type="email" value={c.email} onChange={(e) => set('email', e.target.value)} /></Campo>
        <Campo label="Referente" aiuto="La persona con cui parli di solito.">
          <input className="campo-input" value={c.referente} onChange={(e) => set('referente', e.target.value)} />
        </Campo>
        <Campo label="Pagamento concordato"><input className="campo-input" value={c.pagamento} onChange={(e) => set('pagamento', e.target.value)} /></Campo>
        <Campo label="Sconto di riga %" obbligatorio aiuto="Lo sconto standard su ogni riga d'ordine (0 se non c'è).">
          <input className="campo-input" inputMode="decimal" value={String(c.scontoRiga)} onChange={(e) => set('scontoRiga', Number(e.target.value.replace(',', '.')) || 0)} />
        </Campo>
        <Campo label="Sconto di testata %" aiuto="Sconto extra sul totale ordine (0 se non c'è).">
          <input className="campo-input" inputMode="decimal" value={String(c.scontoTestata)} onChange={(e) => set('scontoTestata', Number(e.target.value.replace(',', '.')) || 0)} />
        </Campo>
      </div>
      <div className="mt-4">
        <Campo label="Note">
          <textarea className="campo-input" rows={2} value={c.note} onChange={(e) => set('note', e.target.value)} />
        </Campo>
      </div>
      <label className="mt-3 flex items-center gap-2 text-base">
        <input type="checkbox" className="h-5 w-5" checked={c.attivo} onChange={(e) => set('attivo', e.target.checked)} />
        Cliente attivo (i clienti non attivi non ricevono le promo via email)
      </label>
      <div className="mt-6 flex justify-end gap-3">
        <Bottone variante="secondario" onClick={onAnnulla}>Annulla</Bottone>
        <Bottone onClick={salva}>Salva cliente</Bottone>
      </div>
    </div>
  )
}

/* ---------- Pagina clienti ---------- */

export function Clienti({ idSelezionato }: { idSelezionato?: string }) {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'clienti.gestisci')
  const [filtroDitta, setFiltroDitta] = useState('')
  const [ricerca, setRicerca] = useState('')
  const [soloConPremio, setSoloConPremio] = useState(false)
  const [soloCondizioniParticolari, setSoloCondizioniParticolari] = useState(false)
  const [pagina, setPagina] = useState(0)
  const [aperto, setAperto] = useState<Cliente | null>(idSelezionato ? db.clienti.find((c) => c.id === idSelezionato) ?? null : null)
  const [scheda, setScheda] = useState<'anagrafica' | 'regole' | 'premi'>('anagrafica')
  const [formAperto, setFormAperto] = useState(false)
  const [inModifica, setInModifica] = useState<Cliente | null>(null)
  const [elimina, setElimina] = useState<Cliente | null>(null)

  const haCondizioniParticolari = (c: Cliente) =>
    c.scontiSpeciali.length > 0 ||
    c.prezziNetti.length > 0 ||
    c.quantitaMinime.length > 0 ||
    c.premiFineAnno.length > 0

  const filtrati = useMemo(() => {
    const q = ricerca.trim().toLowerCase()
    return db.clienti.filter((c) => {
      if (filtroDitta && c.dittaId !== filtroDitta) return false
      if (q && !`${c.ragioneSociale} ${c.citta} ${c.provincia} ${c.referente}`.toLowerCase().includes(q)) return false
      if (soloConPremio && c.premiFineAnno.length === 0) return false
      if (soloCondizioniParticolari && !haCondizioniParticolari(c)) return false
      return true
    })
  }, [db.clienti, filtroDitta, ricerca, soloConPremio, soloCondizioniParticolari])

  const pagine = Math.max(1, Math.ceil(filtrati.length / PER_PAGINA))
  const visibili = filtrati.slice(pagina * PER_PAGINA, (pagina + 1) * PER_PAGINA)
  const nomeDitta = (id: string) => db.ditte.find((d) => d.id === id)?.ragioneSociale ?? '—'

  const salvaCliente = (c: Cliente) => {
    aggiorna((prev) => {
      const esiste = prev.clienti.some((x) => x.id === c.id)
      return { ...prev, clienti: esiste ? prev.clienti.map((x) => (x.id === c.id ? c : x)) : [...prev.clienti, c] }
    })
    setFormAperto(false)
    setInModifica(null)
  }

  const clienteAperto = aperto ? db.clienti.find((c) => c.id === aperto.id) ?? null : null

  return (
    <div>
      <IntestazionePagina
        titolo="Clienti"
        sottotitolo={`${filtrati.length} clienti trovati. Ogni cliente appartiene a una ditta mandante.`}
        azioni={!ro && (
          <Bottone onClick={() => { setInModifica(null); setFormAperto(true) }}>+ Nuovo cliente</Bottone>
        )}
      />

      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <select className="campo-input" value={filtroDitta} onChange={(e) => { setFiltroDitta(e.target.value); setPagina(0) }}>
          <option value="">Tutte le ditte mandanti</option>
          {db.ditte.map((d) => <option key={d.id} value={d.id}>{d.ragioneSociale}</option>)}
        </select>
        <input
          className="campo-input"
          placeholder="Cerca per nome, città, provincia o referente…"
          value={ricerca}
          onChange={(e) => { setRicerca(e.target.value); setPagina(0) }}
        />
      </div>

      <div className="mb-4 flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
            checked={soloConPremio}
            onChange={(e) => { setSoloConPremio(e.target.checked); setPagina(0) }}
          />
          Solo clienti con premio a fine anno
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
            checked={soloCondizioniParticolari}
            onChange={(e) => { setSoloCondizioniParticolari(e.target.checked); setPagina(0) }}
          />
          Solo clienti con condizioni particolari
          <span className="text-xs text-muted-foreground font-normal">(sconti speciali, prezzi netti, quantità minime o premi)</span>
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr><th>Ragione sociale</th><th>Ditta mandante</th><th>Città</th><th>Sconto riga</th><th>Regole</th><th>Stato</th>{!ro && <th></th>}</tr>
          </thead>
          <tbody>
            {visibili.map((c) => (
              <tr key={c.id}>
                <td>
                  <button className="font-bold text-primary underline" onClick={() => { setAperto(c); setScheda('anagrafica') }}>
                    {c.ragioneSociale}
                  </button>
                  <div className="text-xs text-muted-foreground">{c.referente}</div>
                </td>
                <td className="text-sm">{nomeDitta(c.dittaId)}</td>
                <td className="text-sm">{c.citta} ({c.provincia})</td>
                <td className="font-semibold">{c.scontoRiga}%{c.scontoTestata > 0 ? ` + ${c.scontoTestata}% testata` : ''}</td>
                <td className="text-xs text-muted-foreground">
                  {c.scontiSpeciali.length} sconti speciali · {c.prezziNetti.length} prezzi netti · {c.quantitaMinime.length} q.tà minime
                </td>
                <td>
                  {c.attivo
                    ? <span className="rounded-full border border-[#2E7D5A] bg-[#2E7D5A]/10 px-2 py-0.5 text-xs font-semibold text-[#236147]">Attivo</span>
                    : <span className="rounded-full border border-zinc-400 bg-zinc-200 px-2 py-0.5 text-xs font-semibold text-zinc-600">Non attivo</span>}
                </td>
                {!ro && (
                  <td><button className="font-semibold text-destructive underline" onClick={() => setElimina(c)}>Elimina</button></td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagine > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3 text-sm">
          <button disabled={pagina === 0} onClick={() => setPagina(pagina - 1)} className="rounded border border-border bg-card px-3 py-1.5 font-semibold disabled:opacity-40">← Precedente</button>
          <span>Pagina {pagina + 1} di {pagine}</span>
          <button disabled={pagina >= pagine - 1} onClick={() => setPagina(pagina + 1)} className="rounded border border-border bg-card px-3 py-1.5 font-semibold disabled:opacity-40">Successiva →</button>
        </div>
      )}

      <Modale aperta={!!clienteAperto} titolo={clienteAperto?.ragioneSociale ?? ''} onChiudi={() => setAperto(null)} larga>
        {clienteAperto && (
          <div>
            <div className="mb-4 flex gap-2 border-b border-border">
              {(['anagrafica', 'regole', 'premi'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setScheda(t)}
                  className={`border-b-2 px-4 py-2 text-sm font-semibold ${scheda === t ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'}`}
                >
                  {t === 'anagrafica' ? 'Anagrafica' : t === 'regole' ? 'Sconti, prezzi netti e quantità minime' : 'Premi a fine anno'}
                </button>
              ))}
            </div>
            {scheda === 'anagrafica' ? (
              <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                <div><span className="font-semibold">Ditta mandante:</span> {nomeDitta(clienteAperto.dittaId)}</div>
                <div><span className="font-semibold">Indirizzo:</span> {clienteAperto.via}, {clienteAperto.cap} {clienteAperto.citta} ({clienteAperto.provincia})</div>
                <div><span className="font-semibold">Telefono:</span> {clienteAperto.telefono || '—'}</div>
                <div><span className="font-semibold">Email:</span> {clienteAperto.email || '—'}</div>
                <div><span className="font-semibold">Referente:</span> {clienteAperto.referente || '—'}</div>
                <div><span className="font-semibold">Pagamento:</span> {clienteAperto.pagamento || '—'}</div>
                <div><span className="font-semibold">Sconto di riga:</span> {clienteAperto.scontoRiga}%</div>
                <div><span className="font-semibold">Sconto di testata:</span> {clienteAperto.scontoTestata}%</div>
                {clienteAperto.note && <div className="md:col-span-2"><span className="font-semibold">Note:</span> {clienteAperto.note}</div>}
                <div className="mt-2 md:col-span-2">
                  {!ro && (
                    <Bottone variante="secondario" onClick={() => { setInModifica(clienteAperto); setAperto(null); setFormAperto(true) }}>
                      Modifica anagrafica
                    </Bottone>
                  )}
                </div>
              </div>
            ) : scheda === 'regole' ? (
              <RegoleCliente cliente={clienteAperto} />
            ) : (
              <PremiFineAnnoCliente cliente={clienteAperto} />
            )}
          </div>
        )}
      </Modale>

      <Modale aperta={formAperto} titolo={inModifica ? `Modifica cliente — ${inModifica.ragioneSociale}` : 'Nuovo cliente'} onChiudi={() => { setFormAperto(false); setInModifica(null) }} larga>
        <FormCliente
          iniziale={inModifica ?? {
            id: nuovoId('cli'), dittaId: filtroDitta || '', ragioneSociale: '', via: '', cap: '', citta: '',
            provincia: '', telefono: '', email: '', referente: '', scontoRiga: 0, scontoTestata: 0,
            pagamento: '', note: '', attivo: true, scontiSpeciali: [], prezziNetti: [], quantitaMinime: [], premiFineAnno: [],
          }}
          onSalva={salvaCliente}
          onAnnulla={() => { setFormAperto(false); setInModifica(null) }}
        />
      </Modale>

      <Conferma
        aperta={!!elimina}
        titolo="Eliminare il cliente?"
        messaggio={`Stai per eliminare "${elimina?.ragioneSociale}" con tutti i suoi sconti speciali, prezzi netti, quantità minime e premi a fine anno. L'operazione non si può annullare.`}
        etichettaConferma="Sì, elimina"
        onConferma={() => {
          if (elimina) aggiorna((prev) => ({ ...prev, clienti: prev.clienti.filter((c) => c.id !== elimina.id) }))
          setElimina(null)
        }}
        onAnnulla={() => setElimina(null)}
      />
    </div>
  )
}
