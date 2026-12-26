import * as pdf from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker, type Worker } from 'tesseract.js'
pdf.GlobalWorkerOptions.workerSrc = worker

// Analisi locale: non trasferire il documento né i dati estratti a servizi esterni.
export async function estrai(file: File, forza: boolean, progress: (s: string) => void) {
  if (file.size > 10485760) throw Error('Scegli un PDF fino a 10 MB.')
  const doc = await pdf.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    useSystemFonts: true,
    stopAtErrors: true,
  }).promise
  let ocr: Worker | undefined
  const pagine: string[] = []
  try {
    if (doc.numPages > 12) throw Error('Seleziona al massimo 12 pagine per lettura.')
    for (let n = 1; n <= doc.numPages; n++) {
      progress('Lettura pagina ' + n + ' di ' + doc.numPages)
      const p = await doc.getPage(n)
      const righe: { y: number; parts: { x: number; s: string }[] }[] = []
      if (!forza) {
        for (const t of (await p.getTextContent()).items) {
          if (!('str' in t) || !t.str.trim()) continue
          const y = t.transform[5]
          let row = righe.find((r) => Math.abs(r.y - y) < 3)
          if (!row) {
            row = { y, parts: [] }
            righe.push(row)
          }
          row.parts.push({ x: t.transform[4], s: t.str })
        }
      }
      if (!righe.length) {
        progress('OCR italiano · pagina ' + n + ' di ' + doc.numPages)
        ocr ??= await createWorker('ita', 1, {
          workerPath: '/ocr/worker.min.js',
          workerBlobURL: false,
          corePath: '/ocr/tesseract-core-lstm.wasm.js',
          langPath: '/ocr',
          cacheMethod: 'none',
        })
        const canvas = document.createElement('canvas'),
          v = p.getViewport({ scale: 1 })
        const viewport = p.getViewport({ scale: Math.min(3, 2400 / Math.max(v.width, v.height)) })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await p.render({ canvas, viewport }).promise
        pagine.push((await ocr.recognize(canvas)).data.text)
        canvas.height = 0
      } else
        pagine.push(
          righe
            .sort((a, b) => b.y - a.y)
            .map((r) =>
              r.parts
                .sort((a, b) => a.x - b.x)
                .map((x) => x.s)
                .join(' '),
            )
            .join('\n'),
        )
      p.cleanup()
    }
    return pagine.join('\n')
  } finally {
    await ocr?.terminate()
    await doc.destroy()
  }
}
