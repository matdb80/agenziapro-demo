import {z} from 'zod'
export const MAX_RIGHE_BOZZA=500
export const MAX_BYTE_BOZZA=96*1024
const uuid=z.string().uuid()
const dec=(digits:number,max:number)=>z.string().regex(new RegExp('^\\d{1,7}(\\.\\d{1,'+digits+'})?$')).refine(s=>Number(s)<=max)
export const schemaBozza=z.object({
 cliente_id:uuid,data_ordine:z.iso.date(),anno_listino:z.number().int().min(2000).max(2100),
 riferimento:z.string().trim().max(120),tipo_ordine:z.string().trim().max(80),
 // Nessun valore predefinito. Le revisioni senza data rimangono invariate.
 data_consegna:z.iso.date().refine(s=>!s.startsWith('0000-')).optional(),
 data_consegna_cliente:z.literal(true).optional(),
 consegna:z.string().trim().max(160),destinatario:z.string().trim().max(250),
 indirizzo_destinazione:z.string().trim().max(300),note:z.string().trim().max(2000),
 righe:z.array(z.object({articolo_id:uuid,quantita:dec(3,9999999).refine(s=>Number(s)>0),
  sconto_manuale:dec(2,99.99).nullable()}).strict()).min(1).max(MAX_RIGHE_BOZZA),
}).strict().refine(d=>!d.data_consegna_cliente||!!d.data_consegna, {
 path:['data_consegna'], message:'Seleziona la data indicativa da riportare nel PDF cliente.'
})
export const schemaSalvaBozza=z.object({id:uuid,revisione:z.number().int().min(0).max(2147483646),dati:schemaBozza,versione_calcolo:z.string().regex(/^[0-9a-f]{32}$/)}).strict()
export type DatiBozza=z.infer<typeof schemaBozza>
export type RigaBozza=DatiBozza['righe'][number]
export type CalcoloBozza={cliente:{codice:string;nome:string;indirizzo:string;cap:string;citta:string;provincia:string;pagamento:string};
 righe:{articolo_id:string;codice:string;descrizione:string;um:string;quantita:number;listino:number;netto:number;importo:number;fonte:string;sconto:string;minima:number|null;sotto_minima:boolean;avviso?:string;promo?:import('./campagne').Segnale}[];
 lordo:number;sconto_testata:number;imponibile:number;minime_rispettate:boolean;versione_calcolo:string}
export type BozzaSalvata={originali?:import('./originali').OriginaleOrdine[];famiglie?:Record<string,{detail:string;descrizioneFamiglia?:string|null}>|null;ordine_originale?:string|null;id:string;numero:number;revisione:number;calcolo:CalcoloBozza;dati:DatiBozza}
export function nuovaBozza():DatiBozza{
 const now=new Date(),date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).format(now)
 return {cliente_id:'',data_ordine:date,anno_listino:Number(date.slice(0,4)),riferimento:'',tipo_ordine:'',consegna:'',destinatario:'',indirizzo_destinazione:'',note:'',righe:[]}
}
