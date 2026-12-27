import {z} from 'zod'
import {MAX_RIGHE_BOZZA} from './bozze'

export const originePromemoria=z.discriminatedUnion('tipo',[
 z.strictObject({tipo:z.literal('articolo'),id:z.uuid(),clienteId:z.uuid().optional()}),
 z.strictObject({tipo:z.literal('ordine'),id:z.uuid()}),
 z.strictObject({tipo:z.literal('riga'),id:z.uuid(),ordine:z.uuid()}),
 z.strictObject({tipo:z.literal('bozza'),id:z.uuid(),revisione:z.coerce.number().int().positive().max(2147483647),
  posizione:z.coerce.number().int().min(1).max(MAX_RIGHE_BOZZA).optional()})
])
export type OriginePromemoria=z.infer<typeof originePromemoria>
export type AnteprimaPromemoria={
 mandante:string;cliente:string;riferimenti:string[];versione:string;modalita:'reale'|'simulata'
 destinatari:{id:string;nome:string;personale:boolean}[]
}
export type VocePromemoria={
 id:string;istante:string;stato:'simulata'|'in_corso'|'accettata'|'incerto'|'errore'
 revisione:number;completato_il:string|null;mandante:string;mio:boolean;autore:boolean
 dettagli:{mittente:string;destinatario:string;cliente:string;riferimenti:string[];note:string}|null
 precedente:string|null
}
export type ElencoPromemoria={tutti:number;aperti:number;dati:VocePromemoria[]}

export const periodiConsegna = ['tutte', 'passate', 'oggi', 'prossime', 'future'] as const
export type PeriodoConsegna = typeof periodiConsegna[number]
export type Consegna = {
 id:string; numero:number; revisione:number; cliente_nome:string; riferimento:string
 mandante:string; mandante_id:string; originale:string|null; data_consegna:string; data_ordine:string
 periodo:Exclude<PeriodoConsegna,'tutte'>
}
export type CalendarioConsegne = Record<PeriodoConsegna,number> & {dati:Consegna[]; data_oggi:string}
