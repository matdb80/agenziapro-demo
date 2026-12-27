import { useCallback, useLayoutEffect, useRef } from 'react'
import { GripVertical, Maximize2, Minus, X } from 'lucide-react'
import { DialogTitle } from './ui/dialog'

type Punto = { x: number; y: number }
type Props = { ridotta: boolean; alterna: () => void; chiudi: () => void; busy: boolean }

// Il contenuto del portale viene montato dopo il pannello che lo contiene.
// La posizione vive sulla finestra e non forza il rendering della lista a ogni movimento.
export default function BarraSegnalazioni({ ridotta, alterna, chiudi, busy }: Props) {
  const barra = useRef<HTMLElement>(null)
  const posizioni = useRef<{ aperta?: Punto; ridotta?: Punto }>({})
  const presa = useRef<(Punto & { id: number }) | null>(null)
  const modo = ridotta ? 'ridotta' : 'aperta'
  const posiziona = useCallback(
    (p: Punto | undefined) => {
      const finestra = barra.current?.closest<HTMLElement>('[data-seg-dialog]')
      if (!finestra) return
      const maxX = document.documentElement.clientWidth - finestra.offsetWidth
      const maxY = window.innerHeight - finestra.offsetHeight
      const x = Math.max(6, Math.min(maxX - 6, p?.x ?? (ridotta ? maxX - 16 : maxX / 2)))
      const y = Math.max(6, Math.min(maxY - 6, p?.y ?? (ridotta ? maxY - 16 : maxY / 2)))
      finestra.style.left = x + 'px'
      finestra.style.top = y + 'px'
    },
    [ridotta],
  )
  function muovi(p?: Punto) {
    posizioni.current[modo] = p
    posiziona(p)
  }
  useLayoutEffect(() => {
    const finestra = barra.current?.closest<HTMLElement>('[data-seg-dialog]')
    if (!finestra) return
    const adatta = () => posiziona(posizioni.current[modo])
    adatta()
    const observer = new ResizeObserver(adatta)
    observer.observe(finestra)
    window.addEventListener('resize', adatta)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', adatta)
    }
  }, [modo, posiziona])
  return (
    <header className="sg-barra" ref={barra}>
      <DialogTitle>
        <button
          type="button"
          className="sg-presa"
          data-tooltip="Trascina per spostare. Usa le frecce o fai doppio clic per ricentrare."
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return
            const r = barra.current!.closest<HTMLElement>('[data-seg-dialog]')!.getBoundingClientRect()
            presa.current = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const p = presa.current
            if (p?.id === e.pointerId) muovi({ x: e.clientX - p.x, y: e.clientY - p.y })
          }}
          onLostPointerCapture={() => {
            presa.current = null
          }}
          onDoubleClick={() => muovi()}
          onKeyDown={(e) => {
            if (e.key === 'Home') {
              e.preventDefault()
              muovi()
              return
            }
            const passi: Record<string, number[]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
            }
            if (!Object.hasOwn(passi, e.key)) return
            e.preventDefault()
            const [dx, dy] = passi[e.key]
            const r = barra.current!.closest<HTMLElement>('[data-seg-dialog]')!.getBoundingClientRect()
            muovi({ x: r.left + dx * 24, y: r.top + dy * 24 })
          }}
        >
          <GripVertical size={19} aria-hidden="true" />
          Segnalazioni
        </button>
      </DialogTitle>
      <button
        type="button"
        data-tooltip={ridotta ? 'Ripristina segnalazioni' : 'Riduci segnalazioni'}
        aria-label={ridotta ? 'Ripristina' : 'Riduci'}
        onClick={alterna}
      >
        {ridotta ? <Maximize2 size={17} /> : <Minus size={19} />}
      </button>
      <button type="button" aria-label="Chiudi segnalazioni" disabled={busy} onClick={chiudi}>
        <X size={19} />
      </button>
    </header>
  )
}
