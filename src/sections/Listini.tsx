import { useMemo, useState } from 'react'
import type { Articolo } from '@/types'
import { useStore, haPrivilegio } from '@/lib/store'
import { Bottone, Campo, Conferma, ErroriForm, IntestazionePagina, Modale } from '@/components/comuni'
import { fmtValuta, nuovoId, parseNumeroIT } from '@/lib/format'

export function Listini() {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'articoli.gestisci')
  const [dittaId, setDittaId] = useState(db.ditte[0]?.id ?? '')
  const [ricerca, setRicerca] = useState('')
  const [famiglia, setFamiglia] = useState('')
  const [formAperto, setFormAperto] = useState(false)
  const [inModifica, setInModifica] = useState<Articolo | null>(null)
  const [elimina, setElimina] = useState<Articolo | null>(null)

  const articoliDitta = useMemo(() => db.articoli.filter((a) => a.dittaId === dittaId), [db.articoli, dittaId])
  const famiglie = useMemo(() => [...new Set(articoliDitta.map((a) => a.famiglia))], [articoliDitta])

  const visibili = articoliDitta.filter((a) => {
    if (famiglia && a.famiglia !== famiglia) return false
    const q = ricerca.trim().toLowerCase()
    if (q && !`${a.codice} ${a.descrizione}`.toLowerCase().includes(q)) return false
    return true
  })

  return (
    <div>
      <IntestazionePagina
        titolo="Listini e prezzi"
        sottotitolo="Gli articoli di ciascuna ditta con il prezzo di listino."
        azioni={!ro && <Bottone onClick={() => { setInModifica(null); setFormAperto(true) }}>+ Nuovo articolo</Bottone>}
      />

      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <select className="campo-input" value={dittaId} onChange={(e) => { setDittaId(e.target.value); setFamiglia('') }}>
          {db.ditte.map((d) => <option key={d.id} value={d.id}>{d.ragioneSociale}</option>)}
        </select>
        <select className="campo-input" value={famiglia} onChange={(e) => setFamiglia(e.target.value)}>
          <option value="">Tutte le famiglie</option>
          {famiglie.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <input className="campo-input" placeholder="Cerca per codice o descrizione…" value={ricerca} onChange={(e) => setRicerca(e.target.value)} />
      </div>

      <p className="mb-2 text-sm text-muted-foreground">{visibili.length} articoli</p>
      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr><th>Codice</th><th>Descrizione</th><th>Famiglia</th><th>U.M.</th><th className="text-right">Prezzo listino</th><th>Listino</th>{!ro && <th></th>}</tr>
          </thead>
          <tbody>
            {visibili.map((a) => (
              <tr key={a.id}>
                <td className="font-mono font-semibold">{a.codice}</td>
                <td>{a.descrizione}</td>
                <td className="text-sm">{a.famiglia}</td>
                <td className="text-sm">{a.um}</td>
                <td className="text-right font-semibold">{fmtValuta(a.prezzoListino)}</td>
                <td className="text-sm">{a.listino}</td>
                {!ro && (
                  <td className="whitespace-nowrap">
                    <button className="mr-3 font-semibold text-primary underline" onClick={() => { setInModifica(a); setFormAperto(true) }}>Modifica</button>
                    <button className="font-semibold text-destructive underline" onClick={() => setElimina(a)}>Elimina</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modale aperta={formAperto} titolo={inModifica ? `Modifica articolo ${inModifica.codice}` : 'Nuovo articolo'} onChiudi={() => { setFormAperto(false); setInModifica(null) }}>
        <FormArticolo
          iniziale={inModifica ?? { id: nuovoId('art'), dittaId, codice: '', descrizione: '', famiglia: famiglie[0] ?? '', um: 'pz', prezzoListino: 0, listino: 'Listino 2026' }}
          famiglie={famiglie}
          onSalva={(a) => {
            aggiorna((prev) => {
              const esiste = prev.articoli.some((x) => x.id === a.id)
              return { ...prev, articoli: esiste ? prev.articoli.map((x) => (x.id === a.id ? a : x)) : [...prev.articoli, a] }
            })
            setFormAperto(false)
            setInModifica(null)
          }}
          onAnnulla={() => { setFormAperto(false); setInModifica(null) }}
        />
      </Modale>

      <Conferma
        aperta={!!elimina}
        titolo="Eliminare l'articolo?"
        messaggio={`Stai per eliminare "${elimina?.codice} — ${elimina?.descrizione}". Gli ordini già inseriti restano invariati. L'operazione non si può annullare.`}
        etichettaConferma="Sì, elimina"
        onConferma={() => {
          if (elimina) aggiorna((prev) => ({ ...prev, articoli: prev.articoli.filter((a) => a.id !== elimina.id) }))
          setElimina(null)
        }}
        onAnnulla={() => setElimina(null)}
      />
    </div>
  )
}

function FormArticolo({
  iniziale, famiglie, onSalva, onAnnulla,
}: {
  iniziale: Articolo
  famiglie: string[]
  onSalva: (a: Articolo) => void
  onAnnulla: () => void
}) {
  const [a, setA] = useState<Articolo>(iniziale)
  const [prezzoTesto, setPrezzoTesto] = useState(iniziale.prezzoListino ? String(iniziale.prezzoListino).replace('.', ',') : '')
  const [errori, setErrori] = useState<string[]>([])

  const salva = () => {
    const err: string[] = []
    if (!a.codice.trim()) err.push('Manca il codice articolo.')
    if (!a.descrizione.trim()) err.push('Manca la descrizione dell\'articolo.')
    const prezzo = parseNumeroIT(prezzoTesto)
    if (prezzo === null || prezzo <= 0) err.push('Manca il prezzo di listino (o non è valido).')
    setErrori(err)
    if (err.length > 0 || prezzo === null) return
    onSalva({ ...a, codice: a.codice.trim().toUpperCase(), prezzoListino: prezzo })
  }

  return (
    <div>
      <ErroriForm errori={errori} />
      <div className="space-y-4">
        <Campo label="Codice articolo" obbligatorio aiuto="Es. ART-0421">
          <input className="campo-input" value={a.codice} onChange={(e) => setA({ ...a, codice: e.target.value })} />
        </Campo>
        <Campo label="Descrizione" obbligatorio>
          <input className="campo-input" value={a.descrizione} onChange={(e) => setA({ ...a, descrizione: e.target.value })} />
        </Campo>
        <Campo label="Famiglia" aiuto="Serve per raggruppare gli articoli e per le promo su famiglia.">
          <input className="campo-input" list="famiglie" value={a.famiglia} onChange={(e) => setA({ ...a, famiglia: e.target.value })} />
          <datalist id="famiglie">{famiglie.map((f) => <option key={f} value={f} />)}</datalist>
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo label="Unità di misura" aiuto="pz, kg, lt, sacco, conf…">
            <input className="campo-input" value={a.um} onChange={(e) => setA({ ...a, um: e.target.value })} />
          </Campo>
          <Campo label="Prezzo di listino (€)" obbligatorio aiuto="Formato italiano: 1.234,56">
            <input className="campo-input" inputMode="decimal" value={prezzoTesto} onChange={(e) => setPrezzoTesto(e.target.value)} placeholder="0,00" />
          </Campo>
        </div>
        <Campo label="Listino di riferimento">
          <input className="campo-input" value={a.listino} onChange={(e) => setA({ ...a, listino: e.target.value })} />
        </Campo>
        <div className="flex justify-end gap-3 pt-2">
          <Bottone variante="secondario" onClick={onAnnulla}>Annulla</Bottone>
          <Bottone onClick={salva}>Salva articolo</Bottone>
        </div>
      </div>
    </div>
  )
}
