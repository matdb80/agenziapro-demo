import { useMemo } from 'react'
import { useStore, haPrivilegio } from '@/lib/store'
import { BadgeOrdine, Bottone, IntestazionePagina } from '@/components/comuni'
import { fmtData, fmtValuta } from '@/lib/format'
import type { Vista } from './Layout'

export function Panoramica({ naviga }: { naviga: (v: Vista) => void }) {
  const { db, sessione } = useStore()

  const { daInoltrare, ordiniMese, altri } = useMemo(() => {
    const oggi = new Date()
    const meseCorrente = `${oggi.getFullYear()}-${String(oggi.getMonth() + 1).padStart(2, '0')}`
    const ordinati = [...db.ordini].sort((a, b) => b.data.localeCompare(a.data))
    return {
      daInoltrare: ordinati.filter((o) => o.stato === 'Da inoltrare'),
      ordiniMese: db.ordini.filter((o) => o.data.startsWith(meseCorrente)),
      altri: ordinati.filter((o) => o.stato !== 'Da inoltrare'),
    }
  }, [db.ordini])

  const clientiAttivi = db.clienti.filter((c) => c.attivo).length
  const ditteAttive = db.ditte.filter((d) => d.attiva).length
  const nomeDitta = (id: string) => db.ditte.find((d) => d.id === id)?.ragioneSociale ?? '—'
  const nomeCliente = (id: string) => db.clienti.find((c) => c.id === id)?.ragioneSociale ?? '—'

  const kpi = [
    { etichetta: 'Ordini da inoltrare', valore: daInoltrare.length, accento: daInoltrare.length > 0 },
    { etichetta: 'Ordini del mese', valore: ordiniMese.length, accento: false },
    { etichetta: 'Clienti attivi', valore: clientiAttivi, accento: false },
    { etichetta: 'Ditte mandanti', valore: ditteAttive, accento: false },
  ]

  return (
    <div>
      <IntestazionePagina
        titolo="Panoramica"
        sottotitolo="La situazione di oggi a colpo d'occhio. Gli ordini da inoltrare sono sempre in cima."
        azioni={haPrivilegio(sessione, 'ordini.crea') ? <Bottone onClick={() => naviga({ pagina: 'ordini', nuovo: true })}>+ Nuovo ordine</Bottone> : undefined}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpi.map((k) => (
          <div
            key={k.etichetta}
            className={`rounded-md border p-4 ${k.accento ? 'border-accent bg-accent/10' : 'border-border bg-card'}`}
          >
            <div className={`font-titolo text-4xl font-bold ${k.accento ? 'text-accent' : 'text-primary'}`}>
              {k.valore}
            </div>
            <div className="mt-1 text-sm font-medium text-muted-foreground">{k.etichetta}</div>
          </div>
        ))}
      </div>

      {daInoltrare.length > 0 && (
        <div className="mb-6">
          <h2 className="mb-2 text-xl font-bold text-primary">Da inoltrare subito</h2>
          <div className="overflow-x-auto">
            <table className="tabella bg-card">
              <thead>
                <tr>
                  <th>Numero</th><th>Data</th><th>Cliente</th><th>Ditta mandante</th>
                  <th className="text-right">Totale</th><th>Stato</th><th></th>
                </tr>
              </thead>
              <tbody>
                {daInoltrare.map((o) => (
                  <tr key={o.id}>
                    <td className="font-semibold">{o.numero}</td>
                    <td>{fmtData(o.data)}</td>
                    <td>{nomeCliente(o.clienteId)}</td>
                    <td>{nomeDitta(o.dittaId)}</td>
                    <td className="text-right font-semibold">{fmtValuta(o.totale)}</td>
                    <td><BadgeOrdine stato={o.stato} /></td>
                    <td>
                      <button
                        onClick={() => naviga({ pagina: 'ordini', id: o.id })}
                        className="font-semibold text-primary underline"
                      >
                        Apri e inoltra →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <h2 className="mb-2 text-xl font-bold text-primary">Ultimi ordini</h2>
      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr>
              <th>Numero</th><th>Data</th><th>Cliente</th><th>Ditta mandante</th>
              <th className="text-right">Totale</th><th>Stato</th>
            </tr>
          </thead>
          <tbody>
            {altri.slice(0, 8).map((o) => (
              <tr key={o.id} className="cursor-pointer" onClick={() => naviga({ pagina: 'ordini', id: o.id })}>
                <td className="font-semibold">{o.numero}</td>
                <td>{fmtData(o.data)}</td>
                <td>{nomeCliente(o.clienteId)}</td>
                <td>{nomeDitta(o.dittaId)}</td>
                <td className="text-right font-semibold">{fmtValuta(o.totale)}</td>
                <td><BadgeOrdine stato={o.stato} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
