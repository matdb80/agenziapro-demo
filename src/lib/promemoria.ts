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
