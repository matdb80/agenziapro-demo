import { z } from 'zod'

export const campiCliente = [
  ['codice_cliente','Codice cliente',80],['ragione_sociale','Ragione sociale',250],
  ['indirizzo','Indirizzo',250],['cap','CAP',12],['citta','Città',100],
  ['provincia','Provincia',30],['zona','Zona',100],['partita_iva','Partita IVA',40],
  ['codice_fiscale','Codice fiscale',40],['email','Email principale',254],['telefono','Telefono',60],
  ['referente','Referente acquisti',120],['pagamento','Condizioni di pagamento',200],
  ['tipologia','Tipologia',100],['merceologia','Merceologia',100],['note','Note',4000],
] as const
export type CampoCliente = typeof campiCliente[number][0]
const contatto = z.object({nome:z.string().trim().max(120),email:z.string().trim().pipe(z.email().max(254))}).strict()
export type Contatto = z.infer<typeof contatto>
export const tipiPorto=['Assegnato','Franco','Addebito in fattura'] as const
export type Porto=''|typeof tipiPorto[number]
export const salvaModalita=z.object({
  id:z.uuid().nullable(),revisione:z.number().int().positive().max(2147483646).nullable(),
  descrizione:z.string().trim().min(1).max(200).transform(v=>v.replace(/\s+/g,' ')),attiva:z.boolean(),
}).strict().refine(m=>(m.id===null)===(m.revisione===null))
export type Modalita={id:string;descrizione:string;attiva:boolean;revisione:number}
export const sogliaFranco=z.string().trim().max(18)
  .transform(v=>v.includes(',')&&/^[1-9]\d{0,2}(\.\d{3})+,\d{1,2}$/.test(v)?v.replaceAll('.',''):v)
  .transform(v=>v.replace(',','.'))
  .refine(v=>!v||/^\d{1,12}(\.\d{1,2})?$/.test(v),'Inserisci un importo non negativo con massimo due decimali, ad esempio 250,00.')
export type DatiCliente = Record<CampoCliente,string> & {porto:Porto;sopra_euro:string;attivo:boolean;email_referenti:Contatto[]}
export type Cliente = DatiCliente & {id:string;revisione:number}
export const vuotoCliente = ():DatiCliente => ({
  ...Object.fromEntries(campiCliente.map(([key])=>[key,''])) as Record<CampoCliente,string>,porto:'',sopra_euro:'',attivo:true,email_referenti:[],
})
const shape = Object.fromEntries(campiCliente.map(([key,,max])=>[
  key,z.string().trim().min(key==='partita_iva'||key==='ragione_sociale'?1:0).max(max),
])) as Record<CampoCliente,z.ZodString>
export const schemaCliente = z.object({...shape,porto:z.enum(['',...tipiPorto]).optional(),sopra_euro:sogliaFranco.optional(),codice_cliente:shape.codice_cliente.default(''),attivo:z.boolean(),email_referenti:z.array(contatto).max(20).optional()}).strict()
  .refine(d=>!d.sopra_euro||d.porto==='Franco',{path:['sopra_euro'],message:'La soglia è ammessa solo per il porto Franco.'})
  .refine(d=>!d.email||z.email().safeParse(d.email).success,{path:['email'],message:'Email non valida'})
  .refine(d=>{
    const emails=[d.email,...(d.email_referenti??[]).map(r=>r.email)].filter(Boolean).map(e=>e.toLowerCase())
    return new Set(emails).size===emails.length
  },{message:'Indirizzo duplicato tra email principale e referenti.'})
export const schemaSalvaCliente = z.object({
  collega:z.uuid().optional(), verificaIva:z.boolean().optional(), dati:schemaCliente, revisione:z.number().int().positive().max(2147483646).nullable(),
}).strict()
