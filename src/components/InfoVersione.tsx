import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Copy, Info, Search, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog'
import { cercaRilasci, dataRilascio, rilasci } from '../lib/rilasci'
import './info-versione.css'

const corrente = rilasci[0]
const codice = import.meta.env?.VITE_AP_REVISIONE || ''
const versione = 'Versione ' + corrente.numero
const data = dataRilascio(corrente.data)
const riferimento = ['AgenziaPro', 'Collaudo', versione, data, codice].filter(Boolean).join(' · ')

function NoteRilascio() {
  const [ricerca, cerca] = useState('')
  const [esito, impostaEsito] = useState<'inizio' | 'copiato' | 'manuale'>('inizio')
  const campo = useRef<HTMLInputElement>(null)
  const filtro = ricerca.trim()
  const risultati = cercaRilasci(filtro, codice)

  async function copia() {
    try {
      await navigator.clipboard.writeText(riferimento)
      impostaEsito('copiato')
    } catch {
      impostaEsito('manuale')
    }
  }

  return <>
    <div className="iv-testa">
      <DialogTitle>Info versione</DialogTitle>
      <DialogDescription>AgenziaPro · Collaudo</DialogDescription>
    </div>
    <div className="iv-corrente">
      <div>
        <strong>{versione}</strong>
        <div><time dateTime={corrente.data}>{data}</time>{codice && <> · <code>{codice}</code></>}</div>
      </div>
      <button type="button" onClick={copia} aria-label="Copia versione" data-tooltip="Copia i dati della versione per una segnalazione">
        {esito === 'copiato' ? <Check size={16}/> : <Copy size={16}/>}
        <span aria-live="polite">{esito === 'copiato' ? 'Copiata' : 'Copia versione'}</span>
      </button>
      {esito === 'manuale' && <label role="status">Seleziona e copia il testo
        <input readOnly value={riferimento} onFocus={e => e.currentTarget.select()}/>
      </label>}
    </div>
    <div className="iv-filtro">
      <h3>Note di rilascio</h3>
      <div className="iv-cerca">
        <Search size={16} aria-hidden="true"/>
        <input ref={campo} aria-label="Cerca nelle note di rilascio" placeholder="Funzione, data o versione"
          value={ricerca} onChange={e => cerca(e.target.value)}/>
        {ricerca && <button type="button" aria-label="Cancella ricerca" onClick={() => { cerca(''); campo.current?.focus() }}>
          <X size={15}/>
        </button>}
      </div>
    </div>
    <span role="status" className="sr-only">{risultati.length} {risultati.length === 1 ? 'versione' : 'versioni'}</span>
    <div key={filtro} className="iv-elenco" role="region" aria-label="Storico delle versioni">
      {!risultati.length && <p className="iv-vuoto">Nessuna versione trovata. Prova con un’altra parola o cancella la ricerca.</p>}
      {risultati.map((r, indice) => (
        <details key={r.numero} open={!!filtro || indice < 2}>
          <summary>
            <span className="iv-numero">v{r.numero}</span>
            <span className="iv-nota">
              <strong>{r.titolo}</strong>
              <small><time dateTime={r.data}>{dataRilascio(r.data)}</time>
                {r === corrente ? ' · In uso' : <> · <code>{r.codice}</code></>}
              </small>
            </span>
            <ChevronDown size={17} aria-hidden="true"/>
          </summary>
          <ul>{r.note.map(nota => <li key={nota}>{nota}</li>)}</ul>
        </details>
      ))}
    </div>
  </>
}

export default function InfoVersione() {
  const [aperto, apri] = useState(() => location.hash === '#info-versione')
  useEffect(() => {
    const aggiorna = () => apri(location.hash === '#info-versione')
    window.addEventListener('hashchange', aggiorna)
    return () => window.removeEventListener('hashchange', aggiorna)
  }, [])
  function cambia(visibile: boolean) {
    apri(visibile)
    if (!visibile && location.hash === '#info-versione') {
      history.replaceState(history.state, '', location.pathname + location.search)
    }
  }
  return <Dialog open={aperto} onOpenChange={cambia}>
    <DialogTrigger asChild>
      <button type="button" className="ap-icon-btn iv-apri" aria-label="Info versione"
        data-tooltip={versione + ' · Info versione e note di rilascio'}>
        <Info size={19} aria-hidden="true"/><span>Info versione</span>
      </button>
    </DialogTrigger>
    <DialogContent className="ap-dialog iv-dialog" onOpenAutoFocus={e => {
      // Evita di attivare la tastiera del telefono prima che si scelga di cercare.
      e.preventDefault()
      if (e.target instanceof HTMLElement) e.target.focus({ preventScroll: true })
    }}>
      <NoteRilascio/>
    </DialogContent>
  </Dialog>
}
