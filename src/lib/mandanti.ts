import {z} from 'zod'

export type Mandante = {
 id:string; nome:string; codice:string; attiva:boolean; gestisci:boolean
 ordini:boolean; fatture:boolean; clienti:boolean; articoli:boolean
 scrivi_clienti:boolean; bozze:boolean; sconto_manuale:boolean
}

export const campiDitta = [
 ['nome','Ragione sociale',180],['codice','Codice mandante',30],['settore','Settore',120],
 ['partita_iva','Partita IVA',11],['codice_fiscale','Codice fiscale',40],['sdi','Codice SDI',7],
 ['indirizzo','Via e numero civico',200],['cap','CAP',12],['citta','Città',100],['provincia','Provincia',30],
 ['referente','Referente',120],['telefono','Telefono',60],['email','Email principale',254],
 ['email_ordini','Email ordini',254],['pec','PEC',254],
 ['porto','Porto',160],['pagamento','Pagamento abituale',160],['note','Note interne',2000],
] as const
export type CampoDitta=typeof campiDitta[number][0]
export type DatiDitta=Record<CampoDitta,string>&{attiva:boolean}
export type SchedaDitta={id:string;logo?:string|null;revisione:number;dati:DatiDitta}
export function nuovaDitta():DatiDitta {
 return {...Object.fromEntries(campiDitta.map(([key])=>[key,''])) as Record<CampoDitta,string>,attiva:true}
}
export const obbligatorio=(k:CampoDitta)=>['nome','partita_iva','email_ordini'].includes(k)
const campi=Object.fromEntries(campiDitta.map(([k,label,max])=>[
 k,z.string().trim().min(obbligatorio(k)?1:0,label+' obbligatoria.').max(max,label+': massimo '+max+' caratteri.')
  .refine(v=>Array.from(v).every(c=>k==='note'?c.charCodeAt(0)!==0:c.charCodeAt(0)>=32&&c.charCodeAt(0)!==127),label+': caratteri non validi.')
])) as Record<CampoDitta,z.ZodString>
export const datiDitta=z.object({...campi,attiva:z.boolean(),
 codice:campi.codice.toUpperCase().refine(s=>!s||/^[A-Z0-9][A-Z0-9._/-]*$/.test(s),'Usa lettere, numeri, punti, trattini o barre per il codice.'),
 partita_iva:campi.partita_iva.regex(/^[0-9]{11}$/,'La partita IVA deve avere 11 cifre.'),
 email_ordini:campi.email_ordini.refine(v=>z.email().safeParse(v).success,'Email ordini non valida.'),
 email:campi.email.refine(v=>!v||z.email().safeParse(v).success,'Email principale non valida.'),
 pec:campi.pec.refine(v=>!v||z.email().safeParse(v).success,'PEC non valida.'),
}).strict()
export const scritturaDitta=z.object({revisione:z.number().int().positive().max(2147483646).nullable(),dati:datiDitta}).strict()
