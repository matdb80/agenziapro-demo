import {useRef, useState, type RefObject} from 'react'
import {Camera, Download, FileText, Paperclip, Plus, X} from 'lucide-react'
import {size, type Allegato, type RequestApp} from '../lib/documenti'
import {ESTENSIONI, MAX_ORIGINALI, verificaOriginali, type OriginaleOrdine} from '../lib/originali'
import './originali-ordine.css'

type Controllo = {
  modulo: RefObject<HTMLFormElement | null>
  chiedi: boolean
  presenti: number
  occupato: boolean
  errore: string
  azzeraErrore: () => void
  annulla: () => void
  salva: (files: File[]) => void
}

export function AllegaOriginali({modulo, chiedi, presenti, occupato, errore, azzeraErrore, annulla, salva}: Controllo) {
  const selettore = useRef<HTMLInputElement>(null)
  const fotocamera = useRef<HTMLInputElement>(null)
  const [files, impostaFiles] = useState<File[]>([])
  const [avviso, avvisa] = useState('')
  const [inScelta, scegli] = useState(false)
  const domanda = chiedi && !files.length

  function aggiungi(input: HTMLInputElement) {
    const nuovi = Array.from(input.files ?? [])
    input.value = ''
    if (!nuovi.length) return
    const tutti = [...files, ...nuovi]
    try {
      verificaOriginali(tutti)
      impostaFiles(tutti)
      avvisa('')
      azzeraErrore()
    } catch (e) {
      avvisa(e instanceof Error ? e.message : 'Impossibile aggiungere il file.')
    }
  }

  function apri(input: HTMLInputElement | null) {
    scegli(true)
    avvisa('')
    azzeraErrore()
    input?.click()
  }

  function togli(i: number) {
    impostaFiles(files.filter((_, n) => n !== i))
    avvisa('')
    azzeraErrore()
  }

  return <form ref={modulo} className="ap-originali-form" onSubmit={e => {
    e.preventDefault()
    if (occupato) return
    if (domanda || (inScelta && !files.length)) {
      avvisa('Scegli un file oppure usa il pulsante per salvare senza aggiungerne.')
      return
    }
    salva(files)
  }}>
    <div className="ap-originali-titolo"><Paperclip size={18} aria-hidden="true"/>
      <strong>{domanda ? 'Vuoi caricare una scansione o un file dell’ordine originale del cliente?'
        : files.length ? 'Originali da allegare a questa revisione' : 'Originale del cliente'}</strong>
    </div>
    <p>{presenti > 0
      ? 'File già in archivio: '+presenti+'. I nuovi allegati si aggiungono ai precedenti.'
      : 'Il file resterà nella storia dell’ordine per futuri controlli.'} Nessun file verrà inviato via email.</p>
    <input hidden ref={selettore} type="file" multiple accept={ESTENSIONI.map(x => '.'+x).join(',')}
      aria-label="Seleziona originali del cliente" disabled={occupato} onChange={e => aggiungi(e.currentTarget)}/>
    <input hidden ref={fotocamera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment"
      aria-label="Fotografa l’ordine" disabled={occupato} onChange={e => aggiungi(e.currentTarget)}/>
    {files.length > 0 && <ul className="ap-originali-lista" aria-label="File da salvare">
      {files.map((f,i) => <li key={i}>
        <FileText size={17} aria-hidden="true"/>
        <div><strong>{f.name}</strong><small>{size(f.size)}</small></div>
        <button type="button" className="ap-secondary" aria-label={'Rimuovi '+f.name}
          disabled={occupato} onClick={() => togli(i)}><X size={16}/> Rimuovi</button>
      </li>)}
    </ul>}
    <div className="ap-originali-scelta">
      <button type="button" className="ap-secondary" disabled={occupato || files.length >= MAX_ORIGINALI}
        onClick={() => apri(selettore.current)}>
        <Plus size={16}/>{domanda ? 'Sì, allega file' : files.length ? 'Aggiungi file' : 'Aggiungi originale'}</button>
      <button type="button" className="ap-secondary ap-originali-foto" disabled={occupato || files.length >= MAX_ORIGINALI}
        onClick={() => apri(fotocamera.current)}><Camera size={16}/> Scatta foto</button>
    </div>
    <small>Outlook (.msg, .eml), PDF, JPG, PNG, WebP, DOCX, XLS e XLSX. Fino a 8 file e 10 MB in totale.</small>
    {files.some(f => /\.(eml|msg)$/i.test(f.name)) && <p className="ap-warning" role="status">
      Chi può consultare l’ordine potrà scaricare il messaggio intero, inclusi gli allegati incorporati e le eventuali risposte precedenti.
    </p>}
    {(avviso || errore) && <div role="alert" className="ap-error">{avviso || errore}</div>}
    <div className="ap-actions">
      <button type="button" className="ap-secondary" disabled={occupato} onClick={annulla}>Annulla</button>
      {domanda || (inScelta && !files.length)
        ? <button type="button" className="ap-primary" disabled={occupato} onClick={() => salva([])}>
          {occupato ? 'Salvataggio…' : (domanda ? 'No, salva' : 'Salva') + (presenti ? ' senza nuovi file' : ' senza file')}</button>
        : <button type="submit" className="ap-primary" disabled={occupato}>
          {occupato ? 'Salvataggio…' : files.length ? 'Salva bozza con '+files.length+' file' : 'Conferma salvataggio bozza'}
          <kbd>F10</kbd></button>}
    </div>
  </form>
}

const dataOra = new Intl.DateTimeFormat('it-IT', {timeZone:'Europe/Rome',dateStyle:'short',timeStyle:'short'})

export function StoricoOriginali({originali, ordine, mandante, request}: {
  originali?: OriginaleOrdine[]
  ordine: string
  mandante: string
  request: RequestApp
}) {
  const [scaricando, inCorso] = useState('')
  const [errore, segnala] = useState('')
  if (!originali?.length) return null

  async function scarica(file: OriginaleOrdine) {
    inCorso(file.id)
    segnala('')
    try {
      const url = '/api/bozze/'+encodeURIComponent(ordine)+'/originali/'+encodeURIComponent(file.id)
      const r = await request<Allegato>(url+'?mandante='+encodeURIComponent(mandante))
      const raw = atob(r.content)
      if (raw.length !== file.byte || r.filename !== file.nome) throw Error('File incompleto. Ripeti il download.')
      const bytes = new Uint8Array(raw.length)
      for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i)
      const a = document.createElement('a')
      const href = URL.createObjectURL(new Blob([bytes], {type:'application/octet-stream'}))
      a.href = href
      a.download = r.filename
      a.click()
      setTimeout(() => URL.revokeObjectURL(href), 60000)
    } catch (e) {
      segnala(e instanceof Error ? e.message : 'Download non riuscito.')
    } finally { inCorso('') }
  }

  return <details className="ap-originali-storia">
    <summary><Paperclip size={16} aria-hidden="true"/> Originali cliente ({originali.length})</summary>
    <ul className="ap-originali-lista">
      {originali.map(f => <li key={f.id}>
        <span className="ap-tag">Rev. {f.revisione}</span>
        <div><strong>{f.nome}</strong><small>{size(f.byte)} · {dataOra.format(new Date(f.istante))} · {f.operatore} · {f.cliente}</small></div>
        <button type="button" className="ap-secondary" disabled={!!scaricando}
          onClick={() => void scarica(f)} aria-label={'Scarica '+f.nome+' revisione '+f.revisione}>
          <Download size={15}/>{scaricando===f.id ? 'Attendi…' : 'Scarica'}</button>
      </li>)}
    </ul>
    {errore && <p role="alert" className="ap-error">{errore}</p>}
  </details>
}
