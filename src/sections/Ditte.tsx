import { useState } from 'react'
import type { Ditta } from '@/types'
import { useStore, haPrivilegio } from '@/lib/store'
import { Bottone, Campo, Conferma, ErroriForm, IntestazionePagina, Modale } from '@/components/comuni'
import { nuovoId } from '@/lib/format'

const VUOTA: Omit<Ditta, 'id'> = {
  ragioneSociale: '', settore: '', partitaIva: '', codiceFiscale: '',
  via: '', cap: '', citta: '', provincia: '', telefono: '',
  emailOrdini: '', pec: '', sdi: '', porto: '', pagamento: '', note: '', attiva: true,
}

function validaDitta(d: Omit<Ditta, 'id'>): Record<string, string> {
  const e: Record<string, string> = {}
  if (!d.ragioneSociale.trim()) e.ragioneSociale = 'Manca la ragione sociale della ditta.'
  if (!d.partitaIva.trim()) e.partitaIva = 'Manca la partita IVA.'
  else if (!/^\d{11}$/.test(d.partitaIva.trim())) e.partitaIva = 'La partita IVA deve essere di 11 cifre.'
  if (!d.emailOrdini.trim()) e.emailOrdini = 'Manca l\'email ordini: senza di questa non si possono inoltrare gli ordini.'
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.emailOrdini.trim())) e.emailOrdini = 'L\'email ordini non sembra valida (es. ordini@ditta.example).'
  return e
}

export function FormDitta({
  iniziale,
  onSalva,
  onAnnulla,
}: {
  iniziale: Ditta
  onSalva: (d: Ditta) => void
  onAnnulla: () => void
}) {
  const [d, setD] = useState<Ditta>(iniziale)
  const [errori, setErrori] = useState<Record<string, string>>({})
  const set = (k: keyof Ditta, v: string | boolean) => setD((p) => ({ ...p, [k]: v }))

  const salva = () => {
    const e = validaDitta(d)
    setErrori(e)
    if (Object.keys(e).length === 0) onSalva(d)
  }

  return (
    <div>
      <ErroriForm errori={Object.values(errori)} />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Campo label="Ragione sociale" obbligatorio errore={errori.ragioneSociale}>
          <input className="campo-input" value={d.ragioneSociale} onChange={(e) => set('ragioneSociale', e.target.value)} />
        </Campo>
        <Campo label="Settore" aiuto="Es. valvole, prodotti per farmacie, farine…">
          <input className="campo-input" value={d.settore} onChange={(e) => set('settore', e.target.value)} />
        </Campo>
        <Campo label="Partita IVA" obbligatorio errore={errori.partitaIva}>
          <input className="campo-input" value={d.partitaIva} onChange={(e) => set('partitaIva', e.target.value)} maxLength={11} />
        </Campo>
        <Campo label="Codice fiscale">
          <input className="campo-input" value={d.codiceFiscale} onChange={(e) => set('codiceFiscale', e.target.value)} />
        </Campo>
        <Campo label="Via e numero civico">
          <input className="campo-input" value={d.via} onChange={(e) => set('via', e.target.value)} />
        </Campo>
        <div className="grid grid-cols-3 gap-2">
          <Campo label="CAP">
            <input className="campo-input" value={d.cap} onChange={(e) => set('cap', e.target.value)} maxLength={5} />
          </Campo>
          <Campo label="Città">
            <input className="campo-input" value={d.citta} onChange={(e) => set('citta', e.target.value)} />
          </Campo>
          <Campo label="Prov.">
            <input className="campo-input" value={d.provincia} onChange={(e) => set('provincia', e.target.value.toUpperCase())} maxLength={2} />
          </Campo>
        </div>
        <Campo label="Telefono">
          <input className="campo-input" value={d.telefono} onChange={(e) => set('telefono', e.target.value)} />
        </Campo>
        <Campo label="Email ordini" obbligatorio errore={errori.emailOrdini} aiuto="A questo indirizzo il sistema inoltra gli ordini con il PDF.">
          <input className="campo-input" type="email" value={d.emailOrdini} onChange={(e) => set('emailOrdini', e.target.value)} placeholder="ordini@ditta.example" />
        </Campo>
        <Campo label="PEC">
          <input className="campo-input" value={d.pec} onChange={(e) => set('pec', e.target.value)} />
        </Campo>
        <Campo label="Codice SDI">
          <input className="campo-input" value={d.sdi} onChange={(e) => set('sdi', e.target.value.toUpperCase())} maxLength={7} />
        </Campo>
        <Campo label="Porto" aiuto="Es. Franco destino, Franco partenza…">
          <input className="campo-input" value={d.porto} onChange={(e) => set('porto', e.target.value)} />
        </Campo>
        <Campo label="Pagamento abituale" aiuto="Es. 60 gg d.f.f.m.">
          <input className="campo-input" value={d.pagamento} onChange={(e) => set('pagamento', e.target.value)} />
        </Campo>
      </div>
      <div className="mt-4">
        <Campo label="Note interne" aiuto="Es. giorno di visita dell'agente, referente ordini…">
          <textarea className="campo-input" rows={2} value={d.note} onChange={(e) => set('note', e.target.value)} />
        </Campo>
      </div>
      <label className="mt-3 flex items-center gap-2 text-base">
        <input type="checkbox" checked={d.attiva} onChange={(e) => set('attiva', e.target.checked)} className="h-5 w-5" />
        Ditta attiva (se sospesa non si possono creare nuovi ordini)
      </label>
      <div className="mt-6 flex justify-end gap-3">
        <Bottone variante="secondario" onClick={onAnnulla}>Annulla</Bottone>
        <Bottone onClick={salva}>Salva ditta</Bottone>
      </div>
    </div>
  )
}

export function Ditte() {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'ditte.gestisci')
  const [formAperto, setFormAperto] = useState(false)
  const [inModifica, setInModifica] = useState<Ditta | null>(null)
  const [elimina, setElimina] = useState<Ditta | null>(null)
  const [avviso, setAvviso] = useState<string | null>(null)

  const salva = (d: Ditta) => {
    aggiorna((prev) => {
      const esiste = prev.ditte.some((x) => x.id === d.id)
      return {
        ...prev,
        ditte: esiste ? prev.ditte.map((x) => (x.id === d.id ? d : x)) : [...prev.ditte, d],
      }
    })
    setFormAperto(false)
    setInModifica(null)
    setAvviso(`Ditta "${d.ragioneSociale}" salvata correttamente.`)
    setTimeout(() => setAvviso(null), 4000)
  }

  const confermaElimina = () => {
    if (!elimina) return
    aggiorna((prev) => ({
      ...prev,
      ditte: prev.ditte.filter((x) => x.id !== elimina.id),
      clienti: prev.clienti.filter((c) => c.dittaId !== elimina.id),
      articoli: prev.articoli.filter((a) => a.dittaId !== elimina.id),
      promo: prev.promo.filter((p) => p.dittaId !== elimina.id),
    }))
    setElimina(null)
  }

  return (
    <div>
      <IntestazionePagina
        titolo="Ditte mandanti"
        sottotitolo="Le aziende che rappresenti. A ciascuna ditta il sistema inoltra gli ordini via email."
        azioni={!ro && (
          <Bottone onClick={() => { setInModifica(null); setFormAperto(true) }}>+ Nuova ditta</Bottone>
        )}
      />
      {avviso && <div className="mb-4 rounded-md border-l-4 border-[#2E7D5A] bg-[#2E7D5A]/10 p-3 text-sm font-medium text-[#236147]">{avviso}</div>}
      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr>
              <th>Ragione sociale</th><th>Settore</th><th>Sede</th><th>Email ordini</th>
              <th>Pagamento</th><th>Stato</th><th></th>
            </tr>
          </thead>
          <tbody>
            {db.ditte.map((d) => (
              <tr key={d.id}>
                <td>
                  <div className="font-bold">{d.ragioneSociale}</div>
                  <div className="text-xs text-muted-foreground">P.IVA {d.partitaIva}</div>
                </td>
                <td className="text-sm">{d.settore}</td>
                <td className="text-sm">{d.citta} ({d.provincia})</td>
                <td className="text-sm">{d.emailOrdini}</td>
                <td className="text-sm">{d.pagamento}</td>
                <td>
                  {d.attiva
                    ? <span className="rounded-full border border-[#2E7D5A] bg-[#2E7D5A]/10 px-2.5 py-0.5 text-xs font-semibold text-[#236147]">Attiva</span>
                    : <span className="rounded-full border border-zinc-400 bg-zinc-200 px-2.5 py-0.5 text-xs font-semibold text-zinc-600">Sospesa</span>}
                </td>
                <td className="whitespace-nowrap">
                  {!ro && (
                    <>
                      <button onClick={() => { setInModifica(d); setFormAperto(true) }} className="mr-3 font-semibold text-primary underline">Modifica</button>
                      <button onClick={() => setElimina(d)} className="font-semibold text-destructive underline">Elimina</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modale
        aperta={formAperto}
        titolo={inModifica ? `Modifica ditta — ${inModifica.ragioneSociale}` : 'Nuova ditta mandante'}
        onChiudi={() => { setFormAperto(false); setInModifica(null) }}
        larga
      >
        <FormDitta
          iniziale={inModifica ?? { id: nuovoId('ditta'), ...VUOTA }}
          onSalva={salva}
          onAnnulla={() => { setFormAperto(false); setInModifica(null) }}
        />
      </Modale>

      <Conferma
        aperta={!!elimina}
        titolo="Eliminare la ditta?"
        messaggio={`Stai per eliminare "${elimina?.ragioneSociale}" insieme a tutti i suoi clienti, articoli e promo. Gli ordini già inseriti restano. L'operazione non si può annullare.`}
        etichettaConferma="Sì, elimina"
        onConferma={confermaElimina}
        onAnnulla={() => setElimina(null)}
      />
    </div>
  )
}
