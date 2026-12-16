import { useState } from 'react'
import type { Privilegio, Ruolo, Utente } from '@/types'
import { PRIVILEGI, PRIVILEGI_LABEL, PRIVILEGI_GRUPPO } from '@/types'
import { useStore } from '@/lib/store'
import { privilegiDefault } from '@/lib/privilegi'
import { Bottone, Campo, Conferma, ErroriForm, IntestazionePagina, Modale } from '@/components/comuni'
import { nuovoId } from '@/lib/format'

const RUOLI: Ruolo[] = ['Amministratore', 'Ufficio ordini', 'Sola lettura']

const SPIEGAZIONI: Record<Ruolo, string> = {
  Amministratore: 'Tutti i privilegi attivi.',
  'Ufficio ordini': 'Privilegi predefiniti per inserimento ordini e gestione clienti.',
  'Sola lettura': 'Solo lettura: nessuna modifica consentita.',
}

export function Utenti() {
  const { db, aggiorna, sessione } = useStore()
  const isAdmin = sessione?.ruolo === 'Amministratore'
  const [formAperto, setFormAperto] = useState(false)
  const [utenteModifica, setUtenteModifica] = useState<Utente | null>(null)
  const [elimina, setElimina] = useState<Utente | null>(null)

  const salva = (u: Utente) => {
    aggiorna((prev) => {
      const esiste = prev.utenti.some((x) => x.id === u.id)
      return {
        ...prev,
        utenti: esiste ? prev.utenti.map((x) => (x.id === u.id ? u : x)) : [...prev.utenti, u],
      }
    })
  }

  return (
    <div>
      <IntestazionePagina
        titolo="Utenti"
        sottotitolo="Chi può entrare nel gestionale e con quali privilegi."
        azioni={isAdmin ? <Bottone onClick={() => { setUtenteModifica(null); setFormAperto(true) }}>+ Nuovo utente</Bottone> : undefined}
      />

      <div className="overflow-x-auto">
        <table className="tabella bg-card">
          <thead>
            <tr><th>Nome</th><th>Nome utente</th><th>Email</th><th>Ruolo</th><th>Privilegi</th>{isAdmin && <th></th>}</tr>
          </thead>
          <tbody>
            {db.utenti.map((u) => (
              <tr key={u.id}>
                <td className="font-bold">{u.nome}</td>
                <td className="font-mono text-sm">{u.username}</td>
                <td className="text-sm">{u.email}</td>
                <td>
                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    u.ruolo === 'Amministratore'
                      ? 'border-primary bg-primary/10 text-primary'
                      : u.ruolo === 'Ufficio ordini'
                        ? 'border-accent bg-accent/10 text-[#7a6227]'
                        : 'border-zinc-400 bg-zinc-200 text-zinc-600'
                  }`}>
                    {u.ruolo}
                  </span>
                </td>
                <td className="text-sm">
                  {u.ruolo === 'Amministratore' ? (
                    <span className="text-muted-foreground">Tutti</span>
                  ) : (
                    <span className="text-muted-foreground">
                      {(u.privilegi ?? []).length} / {PRIVILEGI.length}
                    </span>
                  )}
                </td>
                {isAdmin && (
                  <td>
                    <div className="flex gap-3">
                      <button className="font-semibold text-primary underline text-sm" onClick={() => { setUtenteModifica(u); setFormAperto(true) }}>
                        Modifica
                      </button>
                      {u.username !== sessione?.username && (
                        <button className="font-semibold text-destructive underline text-sm" onClick={() => setElimina(u)}>Elimina</button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-sm text-muted-foreground">
        Le password sono solo dimostrative: in un gestionale vero sarebbero protette e cifrate.
      </p>

      <Modale aperta={formAperto} titolo={utenteModifica ? `Modifica ${utenteModifica.nome}` : 'Nuovo utente'} onChiudi={() => setFormAperto(false)}>
        <FormUtente
          utente={utenteModifica}
          onSalva={(u) => { salva(u); setFormAperto(false) }}
          onAnnulla={() => setFormAperto(false)}
        />
      </Modale>

      <Conferma
        aperta={!!elimina}
        titolo="Eliminare l'utente?"
        messaggio={`"${elimina?.nome}" non potrà più accedere al gestionale. L'operazione non si può annullare.`}
        etichettaConferma="Sì, elimina"
        onConferma={() => {
          if (elimina) aggiorna((prev) => ({ ...prev, utenti: prev.utenti.filter((u) => u.id !== elimina.id) }))
          setElimina(null)
        }}
        onAnnulla={() => setElimina(null)}
      />
    </div>
  )
}
function FormUtente({ utente, onSalva, onAnnulla }: { utente?: Utente | null; onSalva: (u: Utente) => void; onAnnulla: () => void }) {
  const [nome, setNome] = useState(utente?.nome ?? '')
  const [email, setEmail] = useState(utente?.email ?? '')
  const [username, setUsername] = useState(utente?.username ?? '')
  const [ruolo, setRuolo] = useState<Ruolo>(utente?.ruolo ?? 'Ufficio ordini')
  const [password, setPassword] = useState(utente?.password ?? '')
  const [privilegi, setPrivilegi] = useState<Privilegio[]>(utente?.privilegi ?? privilegiDefault(utente?.ruolo ?? 'Ufficio ordini'))
  const [errori, setErrori] = useState<string[]>([])

  const cambiaRuolo = (r: Ruolo) => {
    setRuolo(r)
    if (r === 'Amministratore') {
      setPrivilegi([...PRIVILEGI])
    } else if (r === 'Ufficio ordini') {
      setPrivilegi(privilegiDefault('Ufficio ordini'))
    } else {
      setPrivilegi(privilegiDefault('Sola lettura'))
    }
  }

  const togglePrivilegio = (p: Privilegio) => {
    setPrivilegi((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]))
  }

  const salva = () => {
    const err: string[] = []
    if (!nome.trim()) err.push('Manca il nome della persona.')
    if (!username.trim()) err.push('Manca il nome utente per l\'accesso.')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err.push('L\'email non sembra valida.')
    if (!password || password.length < 4) err.push('La password deve avere almeno 4 caratteri.')
    setErrori(err)
    if (err.length > 0) return
    onSalva({
      id: utente?.id ?? nuovoId('ute'),
      nome: nome.trim(),
      email: email.trim(),
      username: username.trim(),
      ruolo,
      password,
      privilegi: ruolo === 'Amministratore' ? undefined : privilegi,
    })
  }

  return (
    <div>
      <ErroriForm errori={errori} />
      <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Campo label="Nome e cognome" obbligatorio>
            <input className="campo-input" value={nome} onChange={(e) => setNome(e.target.value)} />
          </Campo>
          <Campo label="Email">
            <input className="campo-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Campo>
          <Campo label="Nome utente" obbligatorio aiuto="Quello che digita per entrare, es. mario.rossi">
            <input className="campo-input" value={username} onChange={(e) => setUsername(e.target.value)} />
          </Campo>
          <Campo label="Password" obbligatorio aiuto="Solo dimostrativa in questa app di prova.">
            <input className="campo-input" type="text" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Campo>
        </div>

        <Campo label="Ruolo" obbligatorio aiuto={SPIEGAZIONI[ruolo]}>
          <select className="campo-input" value={ruolo} onChange={(e) => cambiaRuolo(e.target.value as Ruolo)}>
            {RUOLI.map((r) => <option key={r}>{r}</option>)}
          </select>
        </Campo>

        {ruolo !== 'Amministratore' && (
          <div className="rounded-md border border-border bg-card p-4">
            <p className="mb-3 text-sm font-semibold">Privilegi</p>
            <p className="mb-3 text-xs text-muted-foreground">
              Seleziona le azioni che l'utente può compiere. Gli Amministratori hanno sempre tutti i privilegi.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {Object.entries(PRIVILEGI_GRUPPO).map(([gruppo, lista]) => (
                <div key={gruppo} className="rounded-md bg-muted p-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{gruppo}</p>
                  <div className="space-y-2">
                    {lista.map((p) => (
                      <label key={p} className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                          checked={privilegi.includes(p)}
                          onChange={() => togglePrivilegio(p)}
                        />
                        {PRIVILEGI_LABEL[p]}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <Bottone variante="secondario" onClick={onAnnulla}>Annulla</Bottone>
          <Bottone onClick={salva}>Salva utente</Bottone>
        </div>
      </div>
    </div>
  )
}
