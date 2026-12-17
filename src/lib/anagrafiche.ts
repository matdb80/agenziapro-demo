import { z } from 'zod'

export const campiCliente = [
  ['codice_cliente','Codice cliente',80],['ragione_sociale','Ragione sociale',250],
  ['indirizzo','Indirizzo',250],['cap','CAP',12],['citta','Città',100],
  ['provincia','Provincia',30],['zona','Zona',100],['partita_iva','Partita IVA',40],
  ['codice_fiscale','Codice fiscale',40],['email','Email',254],['telefono','Telefono',60],
  ['referente','Referente acquisti',120],['pagamento','Condizioni di pagamento',200],
  ['tipologia','Tipologia',100],['merceologia','Merceologia',100],['note','Note',4000],
] as const
export type CampoCliente = typeof campiCliente[number][0]
export type DatiCliente = Record<CampoCliente,string> & {attivo:boolean}
export type Cliente = DatiCliente & {id:string;revisione:number}
export const vuotoCliente = ():DatiCliente => ({
  ...Object.fromEntries(campiCliente.map(([key])=>[key,''])) as Record<CampoCliente,string>,attivo:true,
})
const shape = Object.fromEntries(campiCliente.map(([key,,max])=>[
  key,z.string().trim().min(key==='codice_cliente'||key==='ragione_sociale'?1:0).max(max),
])) as Record<CampoCliente,z.ZodString>
export const schemaCliente = z.object({...shape,attivo:z.boolean()}).strict()
  .refine(d=>!d.email||z.email().safeParse(d.email).success,{path:['email'],message:'Email non valida'})
export const schemaSalvaCliente = z.object({
  dati:schemaCliente, revisione:z.number().int().positive().max(2147483646).nullable(),
}).strict()
