import { useEffect, useRef, useState } from 'react'
import type { StatoOrdine } from '@/types'
import type { StatoPromo } from '@/lib/pricing'

/* ---------------- Badge di stato ---------------- */

const COLORI_ORDINE: Record<StatoOrdine, string> = {
  Bozza: 'bg-zinc-200 text-zinc-700 border-zinc-400',
  'Da inoltrare': 'bg-[#B08D3E] text-white border-[#8f7130]',
  Inoltrato: 'bg-[#2E7D5A] text-white border-[#236147]',
}

export function BadgeOrdine({ stato }: { stato: StatoOrdine }) {
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${COLORI_ORDINE[stato]}`}>
      {stato}
    </span>
  )
}

const COLORI_PROMO: Record<StatoPromo, string> = {
  'In corso': 'bg-[#2E7D5A] text-white border-[#236147]',
  Programmata: 'bg-[#B08D3E] text-white border-[#8f7130]',
  Scaduta: 'bg-zinc-200 text-zinc-600 border-zinc-400',
}

export function BadgePromo({ stato }: { stato: StatoPromo }) {
  return (
    <span className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${COLORI_PROMO[stato]}`}>
      {stato}
    </span>
  )
}

/* ---------------- Campo di form con etichetta ed errore ---------------- */

export function Campo({
  label,
  obbligatorio,
  errore,
  aiuto,
  children,
}: {
  label: string
  obbligatorio?: boolean
  errore?: string
  aiuto?: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label className="campo-label">
        {label} {obbligatorio && <span className="text-destructive">*</span>}
      </label>
      {children}
      {errore ? (
        <p className="campo-errore">⚠ {errore}</p>
      ) : aiuto ? (
        <p className="campo-aiuto">{aiuto}</p>
      ) : null}
    </div>
  )
}

/* ---------------- Finestra modale ---------------- */

export function Modale({
  aperta,
  titolo,
  onChiudi,
  children,
  larga,
}: {
  aperta: boolean
  titolo: string
  onChiudi: () => void
  children: React.ReactNode
  larga?: boolean
}) {
  if (!aperta) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={onChiudi}>
      <div
        className={`max-h-[90vh] w-full overflow-y-auto rounded-lg border border-border bg-card shadow-xl ${larga ? 'max-w-4xl' : 'max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-primary px-5 py-3">
          <h3 className="font-titolo text-lg font-bold text-primary-foreground">{titolo}</h3>
          <button
            onClick={onChiudi}
            className="rounded px-2 py-0.5 text-xl leading-none text-primary-foreground/80 hover:bg-white/10"
            aria-label="Chiudi" data-tooltip="Chiudi finestra"
          >
            ×
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

/* ---------------- Conferma prima di azioni irreversibili ---------------- */

export function Conferma({
  aperta,
  titolo,
  messaggio,
  etichettaConferma = 'Conferma',
  onConferma,
  onAnnulla,
}: {
  aperta: boolean
  titolo: string
  messaggio: string
  etichettaConferma?: string
  onConferma: () => void
  onAnnulla: () => void
}) {
  return (
    <Modale aperta={aperta} titolo={titolo} onChiudi={onAnnulla}>
      <p className="mb-6 text-base">{messaggio}</p>
      <div className="flex justify-end gap-3">
        <button onClick={onAnnulla} className="rounded-md border border-border bg-secondary px-5 py-2.5 text-base font-semibold text-secondary-foreground hover:brightness-95">
          Annulla
        </button>
        <button onClick={onConferma} className="rounded-md bg-destructive px-5 py-2.5 text-base font-semibold text-destructive-foreground hover:brightness-110">
          {etichettaConferma}
        </button>
      </div>
    </Modale>
  )
}

/* ---------------- Riquadro errori di salvataggio ---------------- */

export function ErroriForm({ errori }: { errori: string[] }) {
  if (errori.length === 0) return null
  return (
    <div className="mb-4 rounded-md border-2 border-destructive bg-destructive/10 p-4">
      <p className="mb-1 font-bold text-destructive">
        Salvataggio bloccato — manca ancora qualcosa:
      </p>
      <ul className="list-inside list-disc space-y-0.5 text-sm text-destructive">
        {errori.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    </div>
  )
}

/* ---------------- Avviso informativo ---------------- */

export function Avviso({ tipo, testo }: { tipo: 'ok' | 'errore' | 'info'; testo: string }) {
  const stili = {
    ok: 'border-[#2E7D5A] bg-[#2E7D5A]/10 text-[#236147]',
    errore: 'border-destructive bg-destructive/10 text-destructive',
    info: 'border-accent bg-accent/10 text-[#7a6227]',
  }
  return <div className={`rounded-md border-l-4 p-3 text-sm font-medium ${stili[tipo]}`}>{testo}</div>
}

/* ---------------- Autocompletamento ---------------- */

export interface OpzioneAuto {
  valore: string
  etichetta: string
  dettaglio?: string
}

export function Autocompletamento({
  valore,
  opzioni,
  onCambia,
  onScegli,
  placeholder,
  errore,
  disabilitato,
}: {
  valore: string // testo digitato
  opzioni: OpzioneAuto[]
  onCambia: (testo: string) => void
  onScegli: (opzione: OpzioneAuto) => void
  placeholder?: string
  errore?: boolean
  disabilitato?: boolean
}) {
  const [aperto, setAperto] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const chiudi = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAperto(false)
    }
    document.addEventListener('mousedown', chiudi)
    return () => document.removeEventListener('mousedown', chiudi)
  }, [])

  return (
    <div ref={ref} className="relative">
      <input
        className={`campo-input ${errore ? 'border-destructive ring-1 ring-destructive' : ''}`}
        value={valore}
        placeholder={placeholder}
        disabled={disabilitato}
        onChange={(e) => {
          onCambia(e.target.value)
          setAperto(true)
        }}
        onFocus={() => setAperto(true)}
      />
      {aperto && opzioni.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-border bg-card shadow-lg">
          {opzioni.slice(0, 12).map((o) => (
            <li key={o.valore}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left text-sm hover:bg-accent/20"
                onMouseDown={() => {
                  onScegli(o)
                  setAperto(false)
                }}
              >
                <span className="font-semibold">{o.etichetta}</span>
                {o.dettaglio && <span className="ml-2 text-muted-foreground">{o.dettaglio}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------------- Intestazione pagina ---------------- */

export function IntestazionePagina({ titolo, sottotitolo, azioni }: { titolo: string; sottotitolo?: string; azioni?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b-2 border-primary pb-3">
      <div>
        <h1 className="text-3xl font-bold text-primary">{titolo}</h1>
        {sottotitolo && <p className="mt-0.5 text-sm text-muted-foreground">{sottotitolo}</p>}
      </div>
      {azioni && <div className="flex gap-2">{azioni}</div>}
    </div>
  )
}

/* ---------------- Bottone principale grande ---------------- */

export function Bottone({
  children,
  onClick,
  variante = 'primario',
  disabilitato,
  tipo = 'button',
  titolo,
}: {
  children: React.ReactNode
  onClick?: () => void
  variante?: 'primario' | 'secondario' | 'pericolo' | 'ottone'
  disabilitato?: boolean
  tipo?: 'button' | 'submit'
  titolo?: string
}) {
  const stili = {
    primario: 'bg-primary text-primary-foreground hover:brightness-110',
    secondario: 'border border-border bg-secondary text-secondary-foreground hover:brightness-95',
    pericolo: 'bg-destructive text-destructive-foreground hover:brightness-110',
    ottone: 'bg-accent text-accent-foreground hover:brightness-110',
  }
  return (
    <button
      type={tipo}
      title={titolo}
      disabled={disabilitato}
      onClick={onClick}
      className={`rounded-md px-5 py-2.5 text-base font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${stili[variante]}`}
    >
      {children}
    </button>
  )
}
