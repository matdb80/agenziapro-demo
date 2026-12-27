import { z } from 'zod'
import type { ScopedQuery } from './api'
import { validFile } from './mail'
import { BYTE_ORIGINALI, MAX_ORIGINALI, nomeOriginaleValido } from '../src/lib/originali'

const file = z.object({
  filename: z.string().max(160).refine(nomeOriginaleValido),
  content: z.string().min(12).max(4 * Math.ceil(BYTE_ORIGINALI / 3)),
}).strict()

// Solo riconoscimento del formato. Nessuna interpretazione di HTML, link o allegati.
function messaggioOutlook(b: Buffer) {
  if (b.length < 1536 || b.toString('hex', 0, 8) !== 'd0cf11e0a1b11ae1'
    || b.readUInt16LE(28) !== 0xfffe) return false
  const versione = b.readUInt16LE(26), shift = b.readUInt16LE(30)
  if (!((versione === 3 && shift === 9) || (versione === 4 && shift === 12))) return false
  const settore = 2 ** shift
  const root = (1 + b.readUInt32LE(48)) * settore
  if (b.length % settore !== 0 || root + settore > b.length ||
      b.toString('utf16le',root,root+20) !== 'Root Entry' || b[root+66] !== 5) return false
  // Gli stream MAPI distinguono un messaggio da altri contenitori OLE, ad esempio un XLS.
  const stream = (nome:string) => {
    const key = Buffer.from(nome+'\0', 'utf16le')
    let i = b.indexOf(key,settore)
    while (i !== -1) {
      if (i % 128 === 0 && b[i+66] === 2 && b.readUInt16LE(i+64) === key.length) return true
      i = b.indexOf(key,i+key.length)
    }
    return false
  }
  return stream('__properties_version1.0') &&
    (stream('__substg1.0_001A001F') || stream('__substg1.0_001A001E'))
}

function messaggioInternet(b: Buffer) {
  // Controllo limitato alla testata, senza decodificare il corpo MIME.
  const inizio = b.subarray(0,262144).toString('latin1').replace(/^\xEF\xBB\xBF/,'')
  const fine = inizio.search(/\r?\n\r?\n/)
  if (fine < 1) return false
  const header = inizio.slice(0,fine).replace(/\r?\n[ \t]+/g,' ')
  if (header.includes('\0') || header.split(/\r?\n/).some(r => !/^[!-9;-~]+:/.test(r))) return false
  return /^From:[ \t]*\S/im.test(header) && /^Date:[ \t]*\S/im.test(header)
}

function verificaFormato(f: z.infer<typeof file>) {
  const ext = f.filename.split('.').pop()?.toLowerCase()
  if (ext === 'pdf' || ext === 'xls' || ext === 'xlsx') return validFile(f)
  const b = Buffer.from(f.content, 'base64')
  if (b.length < 16 || b.toString('base64') !== f.content) return false
  switch (ext) {
    case 'msg': return messaggioOutlook(b)
    case 'eml': return messaggioInternet(b)
    case 'jpg':
    case 'jpeg':
      return b.readUIntBE(0, 3) === 0xffd8ff && b.readUInt16BE(b.length - 2) === 0xffd9
    case 'png':
      return b.toString('hex', 0, 8) === '89504e470d0a1a0a' && b.toString('latin1', 12, 16) === 'IHDR'
        && b.toString('hex', b.length - 12) === '0000000049454e44ae426082'
    case 'webp':
      return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'
        && b.readUInt32LE(4) + 8 === b.length && ['VP8 ', 'VP8L', 'VP8X'].includes(b.toString('latin1', 12, 16))
    case 'docx':
      return b.readUInt32LE(0) === 0x04034b50 && b.includes('word/document.xml')
        && b.includes('[Content_Types].xml') && !b.includes('vbaProject.bin')
    default:
      return false
  }
}

export const schemaOriginali = z.array(file).max(MAX_ORIGINALI).refine(files =>
  files.reduce((tot, f) => tot + Buffer.byteLength(f.content, 'base64'), 0) <= BYTE_ORIGINALI
  && files.every(verificaFormato))

// La lista contiene solo i metadati. I byte escono solo per il singolo file richiesto.
export async function leggiOriginali(db: ScopedQuery, bozza: string, mandante: string) {
  return (await db.query(`SELECT o.id,o.revisione,o.nome,octet_length(o.contenuto) AS byte,
    r.istante,o.operatore,r.calcolo->'cliente'->>'nome' AS cliente
    FROM agenzia.originali_ordine o JOIN agenzia.revisioni_bozza r USING(bozza_id,revisione)
    WHERE o.bozza_id=$1 AND o.mandante_id=$2 ORDER BY o.revisione DESC,o.posizione`, [bozza, mandante])).rows
}

export async function scaricaOriginale(db: ScopedQuery, bozza: string, mandante: string, id: string) {
  const r = (await db.query(`SELECT nome AS filename,encode(contenuto,'base64') AS content
    FROM agenzia.originali_ordine WHERE bozza_id=$1 AND mandante_id=$2 AND id=$3`,
    [bozza, mandante, id])).rows[0]
  return r && { filename: r.filename, content: String(r.content).replace(/\s/g, '') }
}
