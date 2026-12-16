import { useMemo, useState } from 'react'
import type { Articolo, Cliente, Ordine, RigaOrdine } from '@/types'
import { useStore, haPrivilegio } from '@/lib/store'
import { applicaScontoManuale, calcolaRiga, problemiInoltro, ricalcolaOrdine } from '@/lib/pricing'
import { generaPdfOrdine } from '@/lib/pdf'
import { Autocompletamento, Avviso, BadgeOrdine, Bottone, Campo, Conferma, ErroriForm, IntestazionePagina } from '@/components/comuni'
import { fmtData, fmtValuta, nuovoId, oggiISO } from '@/lib/format'

type NavigaOrdini = (v: { pagina: 'ordini'; id?: string; nuovo?: boolean }) => void

/* =================== Lista ordini =================== */

export function Ordini({ idSelezionato, nuovo, naviga }: { idSelezionato?: string; nuovo?: boolean; naviga: NavigaOrdini }) {
  const { db, sessione } = useStore()
  const puoCreare = haPrivilegio(sessione, 'ordini.crea')
  const [filtroStato, setFiltroStato] = useState('')
  const [ricerca, setRicerca] = useState('')

  if (nuovo && puoCreare) return <EditorOrdine onChiudi={() => naviga({ pagina: 'ordini' })} />
  if (idSelezionato) {
    const ordine = db.ordini.find((o) => o.id === idSelezionato)
    if (ordine) return <DettaglioOrdine ordine={ordine} naviga={naviga} />
  }

  const nomeDitta = (id: string) => db.ditte.find((d) => d.id === id)?.ragioneSociale ?? '—'
  const nomeCliente = (id: string) => db.clienti.find((c) => c.id === id)?.ragioneSociale ?? '—'

  const visibili = [...db.ordini]
    .sort((a, b) => {
      if (a.stato === 'Da inoltrare' && b.stato !== 'Da inoltrare') return -1
      if (b.stato === 'Da inoltrare' && a.stato !== 'Da inoltrare') return 1
      return b.data.localeCompare(a.data) || b.numero.localeCompare(a.numero)
    })
    .filter((o) => {
      if (filtroStato && o.stato !== filtroStato) return false
      const q = ricerca.trim().toLowerCase()
      if (q && !`${o.numero} ${nomeCliente(o.clienteId)} ${nomeDitta(o.dittaId)}`.toLowerCase().includes(q)) return false
      return true
    })

  return (
    <div>
      <IntestazionePagina
        titolo="Ordini"
        sottotitolo="Gli ordini arrivano su carta e si inseriscono qui. Quelli da inoltrare stanno sempre in cima."
        azioni={puoCreare ? <Bottone onClick={() => naviga({ pagina: 'ordini', nuovo: true })}>+ Nuovo ordine da nota cartacea</Bottone> : undefined}
      />

      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <select className="campo-input" value={filtroStato} onChange={(e) => setFiltroStato(e.target.value)}>
          <option value="">Tutti gli stati</option>
          <option>Bozza</option>
          <option>Da inoltrare</option>
          <option>Inoltrato</option>
        </select>
        <input className="campo-input" placeholder="Cerca per numero, cliente o ditta…" value={ricerca} onChange={(e) => setRicerca(e.target.value)} />
      </div>

      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr><th>Numero</th><th>Data</th><th>Cliente</th><th>Ditta mandante</th><th>Riferimento</th><th className="text-right">Totale</th><th>Stato</th></tr>
          </thead>
          <tbody>
            {visibili.map((o) => (
              <tr key={o.id} className="cursor-pointer" onClick={() => naviga({ pagina: 'ordini', id: o.id })}>
                <td className="font-semibold">{o.numero}</td>
                <td>{fmtData(o.data)}</td>
                <td>{nomeCliente(o.clienteId)}</td>
                <td className="text-sm">{nomeDitta(o.dittaId)}</td>
                <td className="text-sm">{o.riferimento || '—'}</td>
                <td className="text-right font-semibold">{fmtValuta(o.totale)}</td>
                <td><BadgeOrdine stato={o.stato} /></td>
              </tr>
            ))}
            {visibili.length === 0 && (
              <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">Nessun ordine trovato con questi filtri.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* =================== Editor ordine =================== */

function EditorOrdine({ ordine, onChiudi }: { ordine?: Ordine; onChiudi: () => void }) {
  const { db, aggiorna, sessione } = useStore()
  const puoCreare = haPrivilegio(sessione, 'ordini.crea')
  const puoModificare = haPrivilegio(sessione, 'ordini.modifica')
  const ro = ordine ? !puoModificare : !puoCreare

  const [dittaId, setDittaId] = useState(ordine?.dittaId ?? '')
  const [clienteId, setClienteId] = useState(ordine?.clienteId ?? '')
  const [data, setData] = useState(ordine?.data ?? oggiISO())
  const [riferimento, setRiferimento] = useState(ordine?.riferimento ?? '')
  const [righe, setRighe] = useState<RigaOrdine[]>(ordine?.righe ?? [])
  const [cercaCliente, setCercaCliente] = useState('')
  const [cercaArticolo, setCercaArticolo] = useState('')
  const [articoloSel, setArticoloSel] = useState<Articolo | null>(null)
  const [quantita, setQuantita] = useState('')
  const [errori, setErrori] = useState<string[]>([])
  const [erroreRiga, setErroreRiga] = useState<string | null>(null)

  const cliente = db.clienti.find((c) => c.id === clienteId)
  const articoliDitta = db.articoli.filter((a) => a.dittaId === dittaId)

  const opzioniClienti = useMemo(() => {
    const q = cercaCliente.trim().toLowerCase()
    return db.clienti
      .filter((c) => c.dittaId === dittaId && c.attivo)
      .filter((c) => !q || `${c.ragioneSociale} ${c.citta}`.toLowerCase().includes(q))
      .slice(0, 50)
      .map((c) => ({ valore: c.id, etichetta: c.ragioneSociale, dettaglio: `${c.citta} (${c.provincia}) — sconto ${c.scontoRiga}%` }))
  }, [db.clienti, dittaId, cercaCliente])

  const opzioniArticoli = useMemo(() => {
    const q = cercaArticolo.trim().toLowerCase()
    return articoliDitta
      .filter((a) => !q || `${a.codice} ${a.descrizione}`.toLowerCase().includes(q))
      .map((a) => ({ valore: a.codice, etichetta: `${a.codice} — ${a.descrizione}`, dettaglio: fmtValuta(a.prezzoListino) }))
  }, [articoliDitta, cercaArticolo])

  const aggiungiRiga = () => {
    setErroreRiga(null)
    if (!cliente) { setErroreRiga('Prima scegli il cliente: senza cliente il sistema non può calcolare prezzi e sconti.'); return }
    if (!articoloSel) { setErroreRiga('Scegli l\'articolo dalla lista dei suggerimenti (digita il codice o la descrizione).'); return }
    const q = Number(quantita)
    if (!quantita || isNaN(q) || q <= 0) { setErroreRiga('Inserisci la quantità (un numero maggiore di zero).'); return }
    if (righe.some((r) => r.codiceArticolo === articoloSel.codice)) {
      setErroreRiga(`L'articolo ${articoloSel.codice} è già nell'ordine: modifica la quantità nella riga esistente.`)
      return
    }
    const riga = calcolaRiga(articoloSel, cliente, db.promo, q, data)
    setRighe((prev) => [...prev, riga])
    setArticoloSel(null)
    setCercaArticolo('')
    setQuantita('')
  }

  const cambiaQuantita = (codice: string, nuovaQta: number) => {
    if (ro || !cliente || !Number.isFinite(nuovaQta)) return
    setRighe((prev) =>
      prev.map((r) => {
        if (r.codiceArticolo !== codice) return r
        const art = articoliDitta.find((a) => a.codice === codice)
        if (!art || nuovaQta <= 0) return r
        const aggiornata = calcolaRiga(art, cliente, db.promo, nuovaQta, data)
        return r.fonte === 'manuale' ? applicaScontoManuale(aggiornata, r.scontoRiga) : aggiornata
      }),
    )
  }

  const cambiaScontoRiga = (codice: string, nuovoSconto: number) => {
    if (ro) return
    setRighe((prev) =>
      prev.map((r) => {
        if (r.codiceArticolo !== codice) return r
        return applicaScontoManuale(r, nuovoSconto)
      }),
    )
  }

  const scontoTestata = cliente?.scontoTestata ?? 0
  const imponibileLordo = Math.round(righe.reduce((s, r) => s + r.importo, 0) * 100) / 100
  const imponibile = Math.round(imponibileLordo * (1 - scontoTestata / 100) * 100) / 100
  const iva = Math.round(imponibile * 0.22 * 100) / 100
  const totale = Math.round((imponibile + iva) * 100) / 100
  const avvisiMinime = righe.filter((r) => r.avvisoMinima).length

  const salva = (stato: 'Bozza' | 'Da inoltrare') => {
    if (ro) return
    const err: string[] = []
    if (!dittaId) err.push('Scegli la ditta mandante.')
    if (!clienteId) err.push('Scegli il cliente (digita il nome e selezionalo dai suggerimenti).')
    if (!data) err.push('Manca la data dell\'ordine.')
    if (righe.length === 0) err.push('L\'ordine non ha righe: aggiungi almeno un articolo con la sua quantità.')
    if (stato === 'Da inoltrare' && avvisiMinime > 0) {
      err.push(`Ci sono ${avvisiMinime} righe sotto la quantità minima: correggi le quantità prima di marcare l'ordine come "Da inoltrare".`)
    }
    setErrori(err)
    if (err.length > 0) return

    aggiorna((prev) => {
      const numero = ordine?.numero ?? `2026-${String(prev.prossimoNumeroOrdine).padStart(4, '0')}`
      const base = {
        id: ordine?.id ?? nuovoId('ord'),
        numero, data, clienteId, dittaId, riferimento, righe,
        stato, dataInoltro: ordine?.dataInoltro,
      }
      const completo = ricalcolaOrdine(base, scontoTestata)
      const esiste = prev.ordini.some((o) => o.id === completo.id)
      return {
        ...prev,
        ordini: esiste ? prev.ordini.map((o) => (o.id === completo.id ? completo : o)) : [completo, ...prev.ordini],
        prossimoNumeroOrdine: esiste ? prev.prossimoNumeroOrdine : prev.prossimoNumeroOrdine + 1,
      }
    })
    onChiudi()
  }

  return (
    <div>
      <IntestazionePagina
        titolo={ordine ? `Modifica ordine ${ordine.numero}` : 'Nuovo ordine da nota cartacea'}
        sottotitolo="Inserisci cliente e articoli: prezzi, sconti e promo li calcola il sistema. Tu non devi fare nessun calcolo."
      />
      <ErroriForm errori={errori} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className="rounded-md border border-border bg-card p-4">
            <h2 className="mb-3 text-lg font-bold text-primary">1. Chi è il cliente</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Campo label="Ditta mandante" obbligatorio aiuto="Prima la ditta: il cliente appartiene a una ditta.">
                <select
                  className="campo-input"
                  value={dittaId}
                  onChange={(e) => { setDittaId(e.target.value); setClienteId(''); setCercaCliente(''); setRighe([]); setArticoloSel(null) }}
                >
                  <option value="">— Scegli la ditta —</option>
                  {db.ditte.filter((d) => d.attiva || d.id === dittaId).map((d) => (
                    <option key={d.id} value={d.id}>{d.ragioneSociale}</option>
                  ))}
                </select>
              </Campo>
              <Campo label="Cliente" obbligatorio aiuto="Digita il nome e scegli dai suggerimenti.">
                <Autocompletamento
                  valore={cliente ? cliente.ragioneSociale : cercaCliente}
                  disabilitato={!dittaId}
                  placeholder={dittaId ? 'Scrivi il nome del cliente…' : 'Prima scegli la ditta'}
                  opzioni={opzioniClienti}
                  onCambia={(t) => { setClienteId(''); setCercaCliente(t) }}
                  onScegli={(o) => { setClienteId(o.valore); setCercaCliente('') }}
                />
              </Campo>
              <Campo label="Data ordine" obbligatorio aiuto="Da questa data dipende quali promo sono valide.">
                <input type="date" className="campo-input" value={data} onChange={(e) => setData(e.target.value)} />
              </Campo>
              <Campo label="Riferimento" aiuto="Es. Banco n. 3 — Sig. Rossi (dalla nota cartacea).">
                <input className="campo-input" value={riferimento} onChange={(e) => setRiferimento(e.target.value)} />
              </Campo>
            </div>
            {cliente && (
              <div className="mt-3 rounded-md bg-muted p-3 text-sm">
                <strong>{cliente.ragioneSociale}</strong> — {cliente.citta} ({cliente.provincia}) ·
                sconto riga <strong>{cliente.scontoRiga}%</strong>
                {cliente.scontoTestata > 0 && <> · sconto testata <strong>{cliente.scontoTestata}%</strong></>} ·
                {' '}{cliente.prezziNetti.length} prezzi netti · {cliente.scontiSpeciali.length} sconti speciali · {cliente.quantitaMinime.length} q.tà minime
              </div>
            )}
          </div>

          <div className="rounded-md border border-border bg-card p-4">
            <h2 className="mb-3 text-lg font-bold text-primary">2. Aggiungi gli articoli</h2>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_140px_auto]">
              <Autocompletamento
                valore={articoloSel ? `${articoloSel.codice} — ${articoloSel.descrizione}` : cercaArticolo}
                disabilitato={!clienteId}
                placeholder={clienteId ? 'Codice o descrizione articolo…' : 'Prima scegli il cliente'}
                opzioni={opzioniArticoli}
                errore={!!erroreRiga}
                onCambia={(t) => { setArticoloSel(null); setCercaArticolo(t) }}
                onScegli={(o) => {
                  const art = articoliDitta.find((a) => a.codice === o.valore)
                  setArticoloSel(art ?? null)
                  setCercaArticolo('')
                }}
              />
              <input
                className="campo-input"
                inputMode="numeric"
                placeholder="Quantità"
                value={quantita}
                onChange={(e) => setQuantita(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && aggiungiRiga()}
              />
              <Bottone variante="ottone" onClick={aggiungiRiga}>+ Aggiungi riga</Bottone>
            </div>
            {erroreRiga && <p className="campo-errore">⚠ {erroreRiga}</p>}
            {articoloSel && cliente && (
              <AnteprimaPrezzo articolo={articoloSel} cliente={cliente} data={data} />
            )}
          </div>

          <div className="rounded-md border border-border bg-card p-4">
            <h2 className="mb-3 text-lg font-bold text-primary">3. Righe dell'ordine</h2>
            {righe.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ancora nessuna riga. Aggiungi gli articoli dalla nota cartacea qui sopra.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="tabella">
                  <thead>
                    <tr>
                      <th>Codice</th><th>Descrizione</th><th>Q.tà</th><th className="text-right">Listino</th>
                      <th className="text-right">Sconto</th>
                      <th>Come è stato calcolato</th><th className="text-right">Netto riga</th><th className="text-right">Importo</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {righe.map((r) => (
                      <tr key={r.codiceArticolo} className={r.avvisoMinima ? 'bg-destructive/10' : ''}>
                        <td className="font-mono font-semibold">{r.codiceArticolo}</td>
                        <td className="text-sm">{r.descrizione}</td>
                        <td>
                          <input
                            className="campo-input w-20 px-2 py-1 text-center"
                            inputMode="numeric"
                            value={r.quantita}
                            onChange={(e) => cambiaQuantita(r.codiceArticolo, Number(e.target.value))}
                          />
                          <span className="text-xs text-muted-foreground"> {r.um}</span>
                        </td>
                        <td className="text-right text-sm">{fmtValuta(r.prezzoListino)}</td>
                        <td className="text-right">
                          <input
                            className="campo-input w-20 px-2 py-1 text-center"
                            inputMode="decimal"
                            disabled={ro}
                            value={r.scontoRiga}
                            onChange={(e) => cambiaScontoRiga(r.codiceArticolo, Number(e.target.value.replace(',', '.')))}
                          />
                          <span className="text-xs text-muted-foreground">%</span>
                        </td>
                        <td className="text-sm">
                          <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${
                            r.fonte === 'netto' ? 'bg-accent/20 text-[#7a6227]' : r.fonte === 'promo' ? 'bg-[#2E7D5A]/15 text-[#236147]' : r.fonte === 'manuale' ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                          }`}>
                            {r.scontoEtichetta}
                          </span>
                          {r.avvisoMinima && (
                            <p className="mt-1 text-xs font-bold text-destructive">⛔ {r.avvisoMinima} — inoltro bloccato</p>
                          )}
                        </td>
                        <td className="text-right font-semibold">{fmtValuta(r.prezzoNetto)}</td>
                        <td className="text-right font-semibold">{fmtValuta(r.importo)}</td>
                        <td>
                          <button
                            className="font-semibold text-destructive underline"
                            onClick={() => setRighe((prev) => prev.filter((x) => x.codiceArticolo !== r.codiceArticolo))}
                          >
                            Togli
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div>
          <div className="sticky top-4 rounded-md border-2 border-primary bg-card p-4">
            <h2 className="mb-3 text-lg font-bold text-primary">Riepilogo</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt>Righe</dt><dd className="font-semibold">{righe.length}</dd></div>
              <div className="flex justify-between"><dt>Imponibile (lordo)</dt><dd className="font-semibold">{fmtValuta(imponibileLordo)}</dd></div>
              {scontoTestata > 0 && (
                <div className="flex justify-between text-[#236147]">
                  <dt>Sconto di testata {scontoTestata}%</dt>
                  <dd className="font-semibold">− {fmtValuta(imponibileLordo - imponibile)}</dd>
                </div>
              )}
              <div className="flex justify-between"><dt>Imponibile netto</dt><dd className="font-semibold">{fmtValuta(imponibile)}</dd></div>
              <div className="flex justify-between"><dt>IVA 22%</dt><dd className="font-semibold">{fmtValuta(iva)}</dd></div>
              <div className="mt-2 flex justify-between border-t-2 border-primary pt-2 text-lg">
                <dt className="font-bold">TOTALE</dt>
                <dd className="font-titolo font-bold text-primary">{fmtValuta(totale)}</dd>
              </div>
            </dl>
            {avvisiMinime > 0 && (
              <div className="mt-3"><Avviso tipo="errore" testo={`${avvisiMinime} righe sotto la quantità minima: l'inoltro resta bloccato finché non correggi.`} /></div>
            )}
            <div className="mt-4 space-y-2">
              {!ro && (
                <>
                  <Bottone onClick={() => salva('Bozza')} disabilitato={righe.length === 0}>Salva come bozza</Bottone>
                  <div className="h-2" />
                  <Bottone variante="ottone" onClick={() => salva('Da inoltrare')} disabilitato={righe.length === 0} titolo="Controlla tutto e prepara l'ordine per l'inoltro via email">
                    Salva: pronto da inoltrare
                  </Bottone>
                </>
              )}
              <div className="h-2" />
              <Bottone variante="secondario" onClick={onChiudi}>Annulla e torna agli ordini</Bottone>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function AnteprimaPrezzo({ articolo, cliente, data }: { articolo: Articolo; cliente: Cliente; data: string }) {
  const { db } = useStore()
  const esempio = calcolaRiga(articolo, cliente, db.promo, 1, data)
  const minima = cliente.quantitaMinime.find((q) => q.codiceArticolo === articolo.codice)
  return (
    <div className="mt-3 rounded-md border border-accent bg-accent/10 p-3 text-sm">
      <strong>{articolo.codice}</strong> · listino {fmtValuta(articolo.prezzoListino)} →{' '}
      per questo cliente: <strong>{fmtValuta(esempio.prezzoNetto)}</strong> ({esempio.scontoEtichetta})
      {minima && (
        <span className="ml-1 font-semibold text-[#7a6227]">
          · quantità minima {minima.minima} {articolo.um}
        </span>
      )}
    </div>
  )
}

/* =================== Dettaglio ordine + inoltro =================== */

function DettaglioOrdine({ ordine, naviga }: { ordine: Ordine; naviga: NavigaOrdini }) {
  const { db, aggiorna, sessione } = useStore()
  const puoModificare = haPrivilegio(sessione, 'ordini.modifica')
  const puoInoltrare = haPrivilegio(sessione, 'ordini.inoltra')
  const puoEliminare = haPrivilegio(sessione, 'ordini.elimina')
  const [modifica, setModifica] = useState(false)
  const [confermaInoltro, setConfermaInoltro] = useState(false)
  const [inviato, setInviato] = useState(false)
  const [elimina, setElimina] = useState(false)

  const ordineAttuale = db.ordini.find((o) => o.id === ordine.id) ?? ordine
  const ditta = db.ditte.find((d) => d.id === ordineAttuale.dittaId)
  const cliente = db.clienti.find((c) => c.id === ordineAttuale.clienteId)
  const problemi = problemiInoltro(ordineAttuale, cliente)

  if (modifica && puoModificare && ordineAttuale.stato !== 'Inoltrato') {
    return <EditorOrdine ordine={ordineAttuale} onChiudi={() => setModifica(false)} />
  }

  const eseguiInoltro = () => {
    if (!puoInoltrare || ordineAttuale.stato === 'Inoltrato' || problemi.length || !ditta || !cliente) return
    aggiorna((prev) => ({
      ...prev,
      ordini: prev.ordini.map((o) =>
        o.id === ordineAttuale.id ? { ...o, stato: 'Inoltrato' as const, dataInoltro: oggiISO() } : o,
      ),
    }))
    if (ditta && cliente) generaPdfOrdine(ordineAttuale, ditta, cliente, db.agenzia)
    setConfermaInoltro(false)
    setInviato(true)
  }

  return (
    <div>
      <IntestazionePagina
        titolo={`Ordine ${ordineAttuale.numero}`}
        sottotitolo={`${ditta?.ragioneSociale ?? '—'} → ${cliente?.ragioneSociale ?? '—'}`}
        azioni={
          <div className="flex gap-2">
            <Bottone variante="secondario" onClick={() => naviga({ pagina: 'ordini' })}>← Tutti gli ordini</Bottone>
            {ditta && cliente && (
              <Bottone variante="secondario" onClick={() => generaPdfOrdine(ordineAttuale, ditta, cliente, db.agenzia)}>
                Scarica PDF
              </Bottone>
            )}
          </div>
        }
      />

      {inviato && ordineAttuale.stato === 'Inoltrato' && (
        <div className="mb-4">
          <Avviso tipo="ok" testo={`Email inviata a ${ditta?.emailOrdini} con il PDF dell'ordine in allegato. L'ordine è ora "Inoltrato" ed è uscito dalla lista dei "Da inoltrare". (Invio simulato nella demo: nessuna email vera parte.)`} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-4 rounded-md border border-border bg-card p-4 text-sm">
        <BadgeOrdine stato={ordineAttuale.stato} />
        <span><strong>Data:</strong> {fmtData(ordineAttuale.data)}</span>
        {ordineAttuale.riferimento && <span><strong>Riferimento:</strong> {ordineAttuale.riferimento}</span>}
        {ordineAttuale.dataInoltro && <span><strong>Inoltrato il:</strong> {fmtData(ordineAttuale.dataInoltro)}</span>}
        {cliente && <span><strong>Pagamento:</strong> {cliente.pagamento || ditta?.pagamento || '—'}</span>}
      </div>

      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr><th>Codice</th><th>Descrizione</th><th className="text-right">Q.tà</th><th className="text-right">Listino</th><th className="text-right">Sconto</th><th>Come è stato calcolato</th><th className="text-right">Netto</th><th className="text-right">Importo</th></tr>
          </thead>
          <tbody>
            {ordineAttuale.righe.map((r, i) => (
              <tr key={i} className={r.avvisoMinima ? 'bg-destructive/10' : ''}>
                <td className="font-mono font-semibold">{r.codiceArticolo}</td>
                <td className="text-sm">{r.descrizione}</td>
                <td className="text-right">{r.quantita} {r.um}</td>
                <td className="text-right text-sm">{fmtValuta(r.prezzoListino)}</td>
                <td className="text-right text-sm">{r.scontoRiga > 0 ? `${r.scontoRiga}%` : '—'}</td>
                <td className="text-sm">
                  {r.scontoEtichetta}
                  {r.avvisoMinima && <p className="mt-1 text-xs font-bold text-destructive">⛔ {r.avvisoMinima}</p>}
                </td>
                <td className="text-right font-semibold">{fmtValuta(r.prezzoNetto)}</td>
                <td className="text-right font-semibold">{fmtValuta(r.importo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex justify-end">
        <dl className="w-72 space-y-1.5 rounded-md border border-border bg-card p-4 text-sm">
          <div className="flex justify-between"><dt>Imponibile (lordo)</dt><dd className="font-semibold">{fmtValuta(ordineAttuale.imponibileLordo)}</dd></div>
          {ordineAttuale.scontoTestataPct > 0 && (
            <div className="flex justify-between text-[#236147]">
              <dt>Sconto testata {ordineAttuale.scontoTestataPct}%</dt>
              <dd>− {fmtValuta(ordineAttuale.imponibileLordo - ordineAttuale.imponibile)}</dd>
            </div>
          )}
          <div className="flex justify-between"><dt>Imponibile netto</dt><dd className="font-semibold">{fmtValuta(ordineAttuale.imponibile)}</dd></div>
          <div className="flex justify-between"><dt>IVA 22%</dt><dd className="font-semibold">{fmtValuta(ordineAttuale.iva)}</dd></div>
          <div className="flex justify-between border-t-2 border-primary pt-2 text-base font-bold">
            <dt>TOTALE</dt><dd className="font-titolo text-primary">{fmtValuta(ordineAttuale.totale)}</dd>
          </div>
        </dl>
      </div>

      {(puoModificare || puoInoltrare) && ordineAttuale.stato !== 'Inoltrato' && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-md border-2 border-accent bg-accent/5 p-4">
          <div className="flex-1">
            <p className="font-bold text-primary">Controlla e inoltra alla ditta</p>
            <p className="text-sm text-muted-foreground">
              Il sistema verifica campi obbligatori, codici e quantità minime, genera il PDF e simula l'invio via email a{' '}
              <strong>{ditta?.emailOrdini}</strong>.
            </p>
          </div>
          {puoModificare && <Bottone variante="secondario" onClick={() => setModifica(true)}>Modifica righe</Bottone>}
          {puoInoltrare && (
            <Bottone
              variante="ottone"
              disabilitato={problemi.length > 0}
              onClick={() => setConfermaInoltro(true)}
              titolo={problemi.length > 0 ? 'Ci sono problemi da risolvere (elenco qui sotto)' : 'Genera il PDF e inoltra via email'}
            >
              {problemi.length === 0 ? 'Controlla e inoltra →' : 'Inoltro bloccato'}
            </Bottone>
          )}
        </div>
      )}

      {problemi.length > 0 && ordineAttuale.stato !== 'Inoltrato' && (
        <div className="mt-4">
          <ErroriForm errori={problemi} />
          {puoModificare && <Bottone variante="secondario" onClick={() => setModifica(true)}>Correggi le righe</Bottone>}
        </div>
      )}

      {puoEliminare && ordineAttuale.stato === 'Bozza' && (
        <div className="mt-4">
          <button className="font-semibold text-destructive underline" onClick={() => setElimina(true)}>Elimina questa bozza</button>
        </div>
      )}

      <Conferma
        aperta={confermaInoltro}
        titolo="Inoltrare l'ordine alla ditta?"
        messaggio={`Verrà generato il PDF dell'ordine ${ordineAttuale.numero} e simulata l'email a ${ditta?.emailOrdini}. Dopo l'inoltro l'ordine non è più modificabile.`}
        etichettaConferma="Sì, inoltra ora"
        onConferma={eseguiInoltro}
        onAnnulla={() => setConfermaInoltro(false)}
      />

      <Conferma
        aperta={elimina}
        titolo="Eliminare la bozza?"
        messaggio={`Stai per eliminare la bozza ${ordineAttuale.numero}. L'operazione non si può annullare.`}
        etichettaConferma="Sì, elimina"
        onConferma={() => {
          if (!puoEliminare || ordineAttuale.stato !== 'Bozza') return
          aggiorna((prev) => ({ ...prev, ordini: prev.ordini.filter((o) => o.id !== ordine.id) }))
          naviga({ pagina: 'ordini' })
        }}
        onAnnulla={() => setElimina(false)}
      />
    </div>
  )
}
