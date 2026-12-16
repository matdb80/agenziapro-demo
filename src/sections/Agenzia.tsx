import { useRef, useState } from 'react'
import { useStore, haPrivilegio } from '@/lib/store'
import type { Agenzia } from '@/types'
import { Campo, IntestazionePagina, Bottone, ErroriForm } from '@/components/comuni'
import { Building2, Upload, Trash2, ImageIcon } from 'lucide-react'

const CAMPI: Array<{
  chiave: keyof Omit<Agenzia, 'logo'>
  label: string
  obbligatorio?: boolean
  aiuto?: string
}> = [
  { chiave: 'ragioneSociale', label: 'Ragione sociale', obbligatorio: true },
  { chiave: 'via', label: 'Indirizzo (via / piazza)', obbligatorio: true },
  { chiave: 'cap', label: 'CAP', obbligatorio: true },
  { chiave: 'citta', label: 'Città', obbligatorio: true },
  { chiave: 'provincia', label: 'Provincia', obbligatorio: true },
  { chiave: 'telefono', label: 'Telefono', obbligatorio: true },
  { chiave: 'email', label: 'Email', obbligatorio: true, aiuto: 'Indirizzo email generale dell\'agenzia.' },
  { chiave: 'pec', label: 'PEC', obbligatorio: true, aiuto: 'Indirizzo di Posta Elettronica Certificata.' },
  { chiave: 'partitaIva', label: 'Partita IVA / Codice fiscale', obbligatorio: true },
  { chiave: 'rea', label: 'REA', obbligatorio: true, aiuto: 'Numero REA di iscrizione al registro delle imprese.' },
  { chiave: 'capitaleSociale', label: 'Capitale sociale', obbligatorio: true },
  { chiave: 'rappresentante', label: 'Rappresentante legale', obbligatorio: true },
  { chiave: 'ruoloRappresentante', label: 'Ruolo rappresentante', obbligatorio: true, aiuto: 'Es. Amministratore Delegato, Titolare, Socio unico…' },
]

export function AgenziaPage() {
  const { db, aggiorna, sessione } = useStore()
  const ro = !haPrivilegio(sessione, 'anagrafica_agenzia.gestisci')
  const [form, setForm] = useState<Agenzia>({ ...db.agenzia })
  const [salvato, setSalvato] = useState(false)
  const [errori, setErrori] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  const valida = (): string[] => {
    const e: string[] = []
    for (const c of CAMPI) {
      if (c.obbligatorio && !form[c.chiave]?.trim()) {
        e.push(`${c.label}: campo obbligatorio mancante.`)
      }
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      e.push('Email: formato non valido.')
    }
    if (form.pec && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.pec)) {
      e.push('PEC: formato non valido.')
    }
    return e
  }

  const salva = () => {
    const e = valida()
    if (e.length > 0) {
      setErrori(e)
      setSalvato(false)
      return
    }
    aggiorna((prev) => ({ ...prev, agenzia: { ...form } }))
    setErrori([])
    setSalvato(true)
    setTimeout(() => setSalvato(false), 3000)
  }

  const caricaLogo = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setErrori((prev) => [...prev, 'Logo: il file deve essere un\'immagine (JPG, PNG, SVG).'])
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrori((prev) => [...prev, 'Logo: l\'immagine non può superare i 2 MB.'])
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setForm((f) => ({ ...f, logo: reader.result as string }))
      setSalvato(false)
      setErrori([])
    }
    reader.readAsDataURL(file)
  }

  const rimuoviLogo = () => {
    setForm((f) => ({ ...f, logo: undefined }))
    setSalvato(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <div>
      <IntestazionePagina
        titolo="Anagrafica agenzia"
        sottotitolo="I dati e il logo della tua agenzia compaiono nei documenti ordine inviati alle ditte mandanti."
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          {/* Logo */}
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="mb-4 flex items-center gap-2 text-primary">
              <ImageIcon className="h-5 w-5" />
              <h2 className="font-titolo text-lg font-bold">Logo agenzia</h2>
            </div>
            <div className="flex flex-wrap items-start gap-5">
              <div className="flex h-28 w-28 items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted">
                {form.logo ? (
                  <img
                    src={form.logo}
                    alt="Logo agenzia"
                    className="h-full w-full rounded-lg object-contain p-1"
                  />
                ) : (
                  <ImageIcon className="h-8 w-8 text-muted-foreground/50" />
                )}
              </div>
              <div className="flex-1 min-w-56">
                <p className="text-sm text-muted-foreground mb-3">
                  Carica il logo della tua agenzia. Verrà mostrato nella barra laterale e in testa a ogni ordine PDF. Formati: JPG, PNG, SVG. Max 2 MB.
                </p>
                {!ro && (
                  <div className="flex flex-wrap gap-2">
                    <Bottone
                      variante="secondario"
                      onClick={() => fileRef.current?.click()}
                    >
                      <Upload className="h-4 w-4 mr-1.5" /> Carica logo
                    </Bottone>
                    {form.logo && (
                      <button
                        type="button"
                        onClick={rimuoviLogo}
                        className="inline-flex items-center rounded-md px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 transition"
                      >
                        <Trash2 className="h-4 w-4 mr-1.5" /> Rimuovi
                      </button>
                    )}
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (f) caricaLogo(f)
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Dati */}
          <div className="rounded-lg border border-border bg-card p-5">
            <div className="mb-4 flex items-center gap-2 text-primary">
              <Building2 className="h-5 w-5" />
              <h2 className="font-titolo text-lg font-bold">Dati dell'agenzia</h2>
            </div>

            <ErroriForm errori={errori} />

            {salvato && (
              <div className="mb-4 rounded-md border border-emerald-500 bg-emerald-50 p-3 text-sm font-medium text-emerald-700">
                Dati salvati correttamente.
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {CAMPI.map((c) => (
                <Campo key={c.chiave} label={c.label} obbligatorio={c.obbligatorio} aiuto={c.aiuto}>
                  <input
                    className="campo-input"
                    value={form[c.chiave] ?? ''}
                    disabled={ro}
                    onChange={(e) => {
                      setForm((f) => ({ ...f, [c.chiave]: e.target.value }))
                      setSalvato(false)
                    }}
                  />
                </Campo>
              ))}
            </div>

            {!ro && (
              <div className="mt-5 flex gap-3">
                <Bottone variante="primario" onClick={salva}>Salva modifiche</Bottone>
                <Bottone
                  variante="secondario"
                  onClick={() => {
                    setForm({ ...db.agenzia })
                    setErrori([])
                    setSalvato(false)
                  }}
                >
                  Annulla
                </Bottone>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="mb-2 font-titolo text-base font-bold text-primary">Anteprima documento</h3>
            <p className="text-sm text-muted-foreground">
              I dati che vedi qui compaiono in alto su ogni ordine PDF inviato alle ditte mandanti. La ditta sa esattamente chi ha trasmesso l'ordine.
            </p>
            <div className="mt-3 rounded-md border border-border bg-muted p-3 text-sm">
              {form.logo && (
                <img src={form.logo} alt="" className="mb-2 h-10 w-auto object-contain" />
              )}
              <p className="font-bold">{db.agenzia.ragioneSociale}</p>
              <p className="text-muted-foreground">{db.agenzia.via}, {db.agenzia.cap} {db.agenzia.citta} ({db.agenzia.provincia})</p>
              <p className="text-muted-foreground">P.IVA {db.agenzia.partitaIva} · REA {db.agenzia.rea}</p>
              <p className="text-muted-foreground">Tel. {db.agenzia.telefono} · {db.agenzia.email}</p>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-card p-5">
            <h3 className="mb-2 font-titolo text-base font-bold text-primary">Note</h3>
            <p className="text-sm text-muted-foreground">
              L'anagrafica agenzia è unica per l'intero gestionale. Se rappresenti più ditte mandanti, i loro ordini riportano tutti questi stessi dati di intestazione più il tuo logo.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
