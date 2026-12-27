import { z } from 'zod'
import { MAX_IMMAGINE } from '../src/lib/segnalazioni'

export const immagine = z
  .string()
  .max(410000)
  .refine((s) => {
    const match = /^data:image\/(webp|jpeg|png);base64,/.exec(s)
    if (!match) return false
    const raw = s.slice(match[0].length),
      bytes = Buffer.from(raw, 'base64')
    if (bytes.length < 16 || bytes.length > MAX_IMMAGINE || bytes.toString('base64') !== raw) return false
    switch (match[1]) {
      case 'webp':
        return (
          bytes.toString('ascii', 0, 4) === 'RIFF' &&
          bytes.toString('ascii', 8, 12) === 'WEBP' &&
          bytes.readUInt32LE(4) + 8 === bytes.length
        )
      case 'jpeg':
        return bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9
      case 'png':
        return bytes.toString('hex', 0, 8) === '89504e470d0a1a0a' && bytes.toString('ascii', 12, 16) === 'IHDR'
      default:
        return false
    }
  })
