export const profili={
 agente:'Agente',agente_admin:'Agente amministratore',
 backoffice:'Backoffice',backoffice_admin:'Backoffice amministratore'
}
export type Profilo=keyof typeof profili
export const amministratore=(p:Profilo)=>p==='agente_admin'||p==='backoffice_admin'
export const privilegi={
 'clienti.leggi':'Vedi clienti','clienti.scrivi':'Gestisci clienti e documenti',
 'articoli.leggi':'Catalogo articoli','ordini.leggi':'Vedi ordini','ordini.bozze':'Compila ordini',
 'ordini.sconto_manuale':'Sconti manuali','fatture.leggi':'Vedi fatture'
}
export type Privilegio=keyof typeof privilegi
export const diritti=Object.keys(privilegi) as Privilegio[]
export const dipendenze:Record<Privilegio,Privilegio[]>={
 'clienti.leggi':[],'articoli.leggi':[],'ordini.leggi':[],'fatture.leggi':[],
 'clienti.scrivi':['clienti.leggi'],
 'ordini.bozze':['clienti.leggi','articoli.leggi','ordini.leggi'],
 'ordini.sconto_manuale':['clienti.leggi','articoli.leggi','ordini.leggi','ordini.bozze']
}
export type Accessi=Record<string,Privilegio[]>
export type Utente={id:string;nome:string;email:string;profilo:Profilo;versione:number;attivo:boolean;attesa:boolean;io:boolean;modificabile:boolean;accessi:Accessi}
