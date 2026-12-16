import { useMemo, useState } from 'react'
import { useStore, haPrivilegio } from '@/lib/store'
import { Avviso, Bottone, Campo, IntestazionePagina } from '@/components/comuni'
import { fmtData, nuovoId, oggiISO } from '@/lib/format'

export function InvioPromo() {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'promo.invia')
  const [dittaId, setDittaId] = useState('')
  const [modo, setModo] = useState<'pdf' | 'testo'>('pdf')
  const [file, setFile] = useState<File | null>(null)
  const [testo, setTesto] = useState('')
  const [oggetto, setOggetto] = useState('')
  const [messaggio, setMessaggio] = useState('')
  const [inviatoOk, setInviatoOk] = useState<string | null>(null)

  const ditta = db.ditte.find((d) => d.id === dittaId)
  const destinatari = useMemo(
    () => db.clienti.filter((c) => c.dittaId === dittaId && c.attivo),
    [db.clienti, dittaId],
  )

  const contenutoOk = modo === 'pdf' ? !!file : testo.trim().length > 0
  const pronto = !!dittaId && contenutoOk && oggetto.trim().length > 0 && destinatari.length > 0

  const invia = () => {
    if (!pronto) return
    aggiorna((prev) => ({
      ...prev,
      inviiPromo: [
        {
          id: nuovoId('inv'), data: oggiISO(), dittaId,
          destinatari: destinatari.length, tipoContenuto: modo,
          nomeFile: modo === 'pdf' ? file!.name : undefined,
          testo: modo === 'testo' ? testo.trim() : undefined,
          oggetto: oggetto.trim(), messaggio: messaggio.trim(), stato: 'Inviato' as const,
        },
        ...prev.inviiPromo,
      ],
    }))
    setInviatoOk(
      `Promo inviata a ${destinatari.length} clienti di ${ditta?.ragioneSociale} (invio simulato nella demo: nessuna email vera parte).`,
    )
    setFile(null); setTesto(''); setOggetto(''); setMessaggio('')
    setTimeout(() => setInviatoOk(null), 8000)
  }

  return (
    <div>
      <IntestazionePagina
        titolo="Invia promo ai clienti"
        sottotitolo="Manda il volantino della ditta (PDF) o un testo scritto al volo a tutti i clienti attivi."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-md border border-border bg-card p-5">
          {inviatoOk && <div className="mb-4"><Avviso tipo="ok" testo={inviatoOk} /></div>}
          <div className="space-y-4">
            <Campo label="Ditta mandante" obbligatorio aiuto="I destinatari sono i suoi clienti attivi.">
              <select className="campo-input" value={dittaId} onChange={(e) => setDittaId(e.target.value)} disabled={ro}>
                <option value="">— Scegli la ditta —</option>
                {db.ditte.map((d) => <option key={d.id} value={d.id}>{d.ragioneSociale}</option>)}
              </select>
            </Campo>

            {dittaId && (
              <div className="rounded-md bg-muted p-3 text-sm">
                Destinatari: <strong>{destinatari.length} clienti attivi</strong> di {ditta?.ragioneSociale}
                {destinatari.length === 0 && (
                  <p className="mt-1 font-semibold text-destructive">Questa ditta non ha clienti attivi: non c'è nessuno a cui inviare.</p>
                )}
              </div>
            )}

            <Campo label="Contenuto della promo" obbligatorio>
              <div className="flex gap-4 pt-1">
                <label className="flex items-center gap-2">
                  <input type="radio" checked={modo === 'pdf'} onChange={() => setModo('pdf')} disabled={ro} />
                  Allega un file PDF (es. volantino della ditta)
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={modo === 'testo'} onChange={() => setModo('testo')} disabled={ro} />
                  Scrivi un testo al volo
                </label>
              </div>
            </Campo>

            {modo === 'pdf' ? (
              <Campo label="File PDF dal computer" obbligatorio aiuto="Il volantino che ti ha mandato la ditta.">
                <input
                  type="file"
                  accept="application/pdf"
                  className="campo-input file:mr-3 file:rounded file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-primary-foreground"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  disabled={ro}
                />
                {file && <p className="campo-aiuto">File scelto: <strong>{file.name}</strong></p>}
              </Campo>
            ) : (
              <Campo label="Testo della promo" obbligatorio aiuto="Quello che i clienti leggeranno nell'email.">
                <textarea className="campo-input" rows={4} value={testo} onChange={(e) => setTesto(e.target.value)} placeholder="Es. Per tutto il mese: −10% sulla linea integratori…" disabled={ro} />
              </Campo>
            )}

            <Campo label="Oggetto dell'email" obbligatorio>
              <input className="campo-input" value={oggetto} onChange={(e) => setOggetto(e.target.value)} placeholder="Es. Promozioni di stagione" disabled={ro} />
            </Campo>
            <Campo label="Messaggio aggiuntivo (facoltativo)">
              <textarea className="campo-input" rows={2} value={messaggio} onChange={(e) => setMessaggio(e.target.value)} placeholder="Gentile cliente, …" disabled={ro} />
            </Campo>

            {!ro && (
              <Bottone
                onClick={invia}
                disabilitato={!pronto}
                titolo={pronto ? 'Invia l\'email a tutti i clienti attivi della ditta' : 'Per attivare il tasto servono: ditta, contenuto (PDF o testo) e oggetto'}
              >
                ✉ Invia a {destinatari.length} clienti
              </Bottone>
            )}
            {!pronto && !ro && (
              <p className="text-sm text-muted-foreground">
                Il tasto Invia si attiva quando hai scelto: la ditta, almeno un contenuto (PDF o testo) e l'oggetto dell'email.
              </p>
            )}
          </div>
        </div>

        <div>
          <h2 className="mb-2 text-xl font-bold text-primary">Storico invii</h2>
          {db.inviiPromo.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ancora nessun invio.</p>
          ) : (
            <div className="space-y-3">
              {db.inviiPromo.map((inv) => (
                <div key={inv.id} className="rounded-md border border-border bg-card p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <strong>{inv.oggetto}</strong>
                    <span className="rounded-full border border-[#2E7D5A] bg-[#2E7D5A]/10 px-2 py-0.5 text-xs font-semibold text-[#236147]">{inv.stato}</span>
                  </div>
                  <p className="mt-1 text-muted-foreground">
                    {fmtData(inv.data)} · {db.ditte.find((d) => d.id === inv.dittaId)?.ragioneSociale ?? '—'} · {inv.destinatari} destinatari
                  </p>
                  <p className="mt-1">
                    {inv.tipoContenuto === 'pdf'
                      ? <>📎 Allegato PDF: <strong>{inv.nomeFile}</strong></>
                      : <>✎ Testo: {inv.testo}</>}
                  </p>
                  {inv.messaggio && <p className="mt-1 text-muted-foreground">“{inv.messaggio}”</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
