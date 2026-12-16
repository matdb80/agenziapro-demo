import { useMemo, useState } from 'react'
import type { ModalitaPromo, Promo } from '@/types'
import { useStore, haPrivilegio } from '@/lib/store'
import { statoPromo } from '@/lib/pricing'
import { BadgePromo, Bottone, Campo, Conferma, ErroriForm, IntestazionePagina, Modale } from '@/components/comuni'
import { fmtData, fmtValuta, nuovoId, oggiISO, parseNumeroIT } from '@/lib/format'

const TESTO_MODALITA: Record<ModalitaPromo, string> = {
  1: 'Extra sconto oltre quantità (serve la soglia)',
  2: 'Prezzo netto oltre quantità (serve la soglia)',
  3: 'Extra sconto senza vincoli',
  4: 'Prezzo netto senza vincoli',
}

function descrizioneModalita(p: Promo): string {
  switch (p.modalita) {
    case 1: return `−${p.valore}% extra oltre ${p.soglia} pz`
    case 2: return `${fmtValuta(p.valore)} oltre ${p.soglia} pz`
    case 3: return `−${p.valore}% su ogni quantità`
    case 4: return `${fmtValuta(p.valore)} su ogni quantità`
  }
}

export function Promo_() {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'promo.gestisci')
  const oggi = oggiISO()
  const [filtroDitta, setFiltroDitta] = useState('')
  const [formAperto, setFormAperto] = useState(false)
  const [inModifica, setInModifica] = useState<Promo | null>(null)
  const [elimina, setElimina] = useState<Promo | null>(null)

  const visibili = useMemo(() => {
    const lista = db.promo.filter((p) => !filtroDitta || p.dittaId === filtroDitta)
    const ordineStato = { 'In corso': 0, Programmata: 1, Scaduta: 2 } as const
    return [...lista].sort((a, b) => ordineStato[statoPromo(a, oggi)] - ordineStato[statoPromo(b, oggi)])
  }, [db.promo, filtroDitta, oggi])

  const nomeDitta = (id: string) => db.ditte.find((d) => d.id === id)?.ragioneSociale ?? '—'

  return (
    <div>
      <IntestazionePagina
        titolo="Promo"
        sottotitolo="Le promozioni con periodo e modalità. Fuori periodo tornano da sole le condizioni standard."
        azioni={!ro && <Bottone onClick={() => { setInModifica(null); setFormAperto(true) }}>+ Nuova promo</Bottone>}
      />

      <div className="mb-4 max-w-sm">
        <select className="campo-input" value={filtroDitta} onChange={(e) => setFiltroDitta(e.target.value)}>
          <option value="">Tutte le ditte mandanti</option>
          {db.ditte.map((d) => <option key={d.id} value={d.id}>{d.ragioneSociale}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr><th>Stato</th><th>Descrizione</th><th>Ditta</th><th>Vale su</th><th>Modalità</th><th>Periodo</th>{!ro && <th></th>}</tr>
          </thead>
          <tbody>
            {visibili.map((p) => (
              <tr key={p.id}>
                <td><BadgePromo stato={statoPromo(p, oggi)} /></td>
                <td className="font-semibold">{p.descrizione}</td>
                <td className="text-sm">{nomeDitta(p.dittaId)}</td>
                <td className="text-sm">
                  {p.target === 'articolo' ? <>Articolo <span className="font-mono font-semibold">{p.codiceArticolo}</span></> : <>Famiglia <span className="font-semibold">{p.famiglia}</span></>}
                </td>
                <td className="text-sm">{descrizioneModalita(p)}</td>
                <td className="whitespace-nowrap text-sm">dal {fmtData(p.dal)}<br />al {fmtData(p.al)}</td>
                {!ro && (
                  <td className="whitespace-nowrap">
                    <button className="mr-3 font-semibold text-primary underline" onClick={() => { setInModifica(p); setFormAperto(true) }}>Modifica</button>
                    <button className="font-semibold text-destructive underline" onClick={() => setElimina(p)}>Elimina</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modale aperta={formAperto} titolo={inModifica ? 'Modifica promo' : 'Nuova promo'} onChiudi={() => { setFormAperto(false); setInModifica(null) }} larga>
        <FormPromo
          iniziale={inModifica}
          dittaIdIniziale={filtroDitta || db.ditte[0]?.id || ''}
          onSalva={(p) => {
            aggiorna((prev) => {
              const esiste = prev.promo.some((x) => x.id === p.id)
              return { ...prev, promo: esiste ? prev.promo.map((x) => (x.id === p.id ? p : x)) : [...prev.promo, p] }
            })
            setFormAperto(false)
            setInModifica(null)
          }}
          onAnnulla={() => { setFormAperto(false); setInModifica(null) }}
        />
      </Modale>

      <Conferma
        aperta={!!elimina}
        titolo="Eliminare la promo?"
        messaggio={`Stai per eliminare "${elimina?.descrizione}". Da subito varranno di nuovo le condizioni standard (listino e sconti cliente).`}
        etichettaConferma="Sì, elimina"
        onConferma={() => {
          if (elimina) aggiorna((prev) => ({ ...prev, promo: prev.promo.filter((p) => p.id !== elimina.id) }))
          setElimina(null)
        }}
        onAnnulla={() => setElimina(null)}
      />
    </div>
  )
}

function FormPromo({
  iniziale, dittaIdIniziale, onSalva, onAnnulla,
}: {
  iniziale: Promo | null
  dittaIdIniziale: string
  onSalva: (p: Promo) => void
  onAnnulla: () => void
}) {
  const { db } = useStore()
  const [dittaId, setDittaId] = useState(iniziale?.dittaId ?? dittaIdIniziale)
  const [descrizione, setDescrizione] = useState(iniziale?.descrizione ?? '')
  const [target, setTarget] = useState<'articolo' | 'famiglia'>(iniziale?.target ?? 'articolo')
  const [codice, setCodice] = useState(iniziale?.codiceArticolo ?? '')
  const [famiglia, setFamiglia] = useState(iniziale?.famiglia ?? '')
  const [dal, setDal] = useState(iniziale?.dal ?? '')
  const [al, setAl] = useState(iniziale?.al ?? '')
  const [modalita, setModalita] = useState<ModalitaPromo | ''>(iniziale?.modalita ?? '')
  const [valore, setValore] = useState(iniziale ? String(iniziale.valore).replace('.', ',') : '')
  const [soglia, setSoglia] = useState(iniziale?.soglia ? String(iniziale.soglia) : '')
  const [errori, setErrori] = useState<string[]>([])

  const articoliDitta = db.articoli.filter((a) => a.dittaId === dittaId)
  const famiglie = [...new Set(articoliDitta.map((a) => a.famiglia))]
  const serveSoglia = modalita === 1 || modalita === 2

  const salva = () => {
    const err: string[] = []
    if (!dittaId) err.push('Scegli la ditta mandante della promo.')
    if (target === 'articolo' && !codice) err.push('Scegli l\'articolo in promo.')
    if (target === 'famiglia' && !famiglia) err.push('Scegli la famiglia in promo.')
    if (!dal || !al) err.push('Manca il periodo: servono sia "valida dal" che "valida al". La promo non può essere senza date.')
    else if (dal > al) err.push('La data di inizio è dopo la data di fine: controlla il periodo.')
    if (modalita === '') err.push('Manca la modalità: scegli una delle quattro modalità di promo.')
    const v = parseNumeroIT(valore)
    if (v === null || v <= 0) err.push('Manca il valore della promo (% o prezzo).')
    let s: number | undefined
    if (serveSoglia) {
      s = Number(soglia)
      if (!soglia || isNaN(s) || s <= 0) err.push('Questa modalità richiede la soglia di quantità (es. "da 20 pz in su").')
    }
    setErrori(err)
    if (err.length > 0 || v === null || modalita === '') return
    const desc =
      descrizione.trim() ||
      `${target === 'articolo' ? codice : `Famiglia ${famiglia}`} — ${TESTO_MODALITA[modalita]}`
    onSalva({
      id: iniziale?.id ?? nuovoId('promo'),
      dittaId, descrizione: desc, target,
      codiceArticolo: target === 'articolo' ? codice : undefined,
      famiglia: target === 'famiglia' ? famiglia : undefined,
      inPromo: true, dal, al, modalita, valore: v, soglia: serveSoglia ? s : undefined,
    })
  }

  return (
    <div>
      <ErroriForm errori={errori} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Campo label="Ditta mandante" obbligatorio>
          <select className="campo-input" value={dittaId} onChange={(e) => { setDittaId(e.target.value); setCodice(''); setFamiglia('') }}>
            {db.ditte.map((d) => <option key={d.id} value={d.id}>{d.ragioneSociale}</option>)}
          </select>
        </Campo>
        <Campo label="La promo vale su" obbligatorio>
          <div className="flex gap-4 pt-2">
            <label className="flex items-center gap-2"><input type="radio" checked={target === 'articolo'} onChange={() => setTarget('articolo')} /> Un articolo</label>
            <label className="flex items-center gap-2"><input type="radio" checked={target === 'famiglia'} onChange={() => setTarget('famiglia')} /> Una famiglia</label>
          </div>
        </Campo>
        {target === 'articolo' ? (
          <Campo label="Articolo" obbligatorio>
            <select className="campo-input" value={codice} onChange={(e) => setCodice(e.target.value)}>
              <option value="">— Scegli l'articolo —</option>
              {articoliDitta.map((a) => <option key={a.id} value={a.codice}>{a.codice} — {a.descrizione}</option>)}
            </select>
          </Campo>
        ) : (
          <Campo label="Famiglia" obbligatorio>
            <select className="campo-input" value={famiglia} onChange={(e) => setFamiglia(e.target.value)}>
              <option value="">— Scegli la famiglia —</option>
              {famiglie.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </Campo>
        )}
        <Campo label="Descrizione (facoltativa)" aiuto="Se la lasci vuota la scrive il sistema.">
          <input className="campo-input" value={descrizione} onChange={(e) => setDescrizione(e.target.value)} />
        </Campo>
        <Campo label="Valida dal" obbligatorio>
          <input type="date" className="campo-input" value={dal} onChange={(e) => setDal(e.target.value)} />
        </Campo>
        <Campo label="Valida al" obbligatorio>
          <input type="date" className="campo-input" value={al} onChange={(e) => setAl(e.target.value)} />
        </Campo>
        <Campo label="Modalità" obbligatorio aiuto="Le modalità 1 e 2 richiedono anche la soglia di quantità.">
          <select className="campo-input" value={modalita} onChange={(e) => setModalita(e.target.value === '' ? '' : (Number(e.target.value) as ModalitaPromo))}>
            <option value="">— Scegli la modalità —</option>
            {([1, 2, 3, 4] as ModalitaPromo[]).map((m) => (
              <option key={m} value={m}>{m}. {TESTO_MODALITA[m]}</option>
            ))}
          </select>
        </Campo>
        <Campo label={modalita === 2 || modalita === 4 ? 'Prezzo promo (€)' : 'Extra sconto (%)'} obbligatorio>
          <input className="campo-input" inputMode="decimal" value={valore} onChange={(e) => setValore(e.target.value)} placeholder={modalita === 2 || modalita === 4 ? '99,00' : '15'} />
        </Campo>
        {serveSoglia && (
          <Campo label="Soglia di quantità" obbligatorio aiuto="La promo scatta solo da questa quantità in su.">
            <input className="campo-input" inputMode="numeric" value={soglia} onChange={(e) => setSoglia(e.target.value)} placeholder="es. 20" />
          </Campo>
        )}
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Bottone variante="secondario" onClick={onAnnulla}>Annulla</Bottone>
        <Bottone onClick={salva}>Salva promo</Bottone>
      </div>
    </div>
  )
}
