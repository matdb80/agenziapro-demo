import { MAX_BYTE_BOZZA } from './bozze'

export type OriginaleOrdine = {
  id: string
  revisione: number
  nome: string
  byte: number
  istante: string
  operatore: string
  cliente: string
}
export const ESTENSIONI = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'docx', 'xls', 'xlsx', 'eml', 'msg']
export const MAX_ORIGINALI = 8
export const BYTE_ORIGINALI = 10 * 1024 * 1024
// Il limite delle righe resta invariato. Lo spazio aggiuntivo è solo per i file in base64.
export const MAX_POST_BOZZA = MAX_BYTE_BOZZA + 4 * Math.ceil(BYTE_ORIGINALI / 3) + 10_000

export function nomeOriginaleValido(nome: string) {
  const punto = nome.lastIndexOf('.')
  return punto > 0 && nome.length <= 160 && nome.slice(0, punto).trim().length > 0
    && ESTENSIONI.includes(nome.slice(punto + 1).toLowerCase())
    && !/[\\/\u202a-\u202e\u2066-\u2069]/u.test(nome)
    && !Array.from(nome).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
}

export function verificaOriginali(files: File[]) {
  if (!files.length || files.length > MAX_ORIGINALI) throw Error('Seleziona da 1 a 8 file alla volta.')
  if (files.some(f => !nomeOriginaleValido(f.name) || !f.size))
    throw Error('Verifica che i file non siano vuoti, che il formato sia ammesso e il nome non superi 160 caratteri.')
  if (files.reduce((n, f) => n + f.size, 0) > BYTE_ORIGINALI)
    throw Error('I file superano 10 MB in totale. Scegli file più piccoli.')
}
