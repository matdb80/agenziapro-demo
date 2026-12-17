type Request=<T>(path:string)=>Promise<T>
type Cliente={id:string;codice_cliente:string;ragione_sociale:string;citta:string;attivo:boolean}
export function cercaClienti(request:Request,mandante:string,attivi=true){
 return async(q:string,offset:number)=>{
  const params=new URLSearchParams({mandante,q,offset:String(offset),attivi:attivi?'1':'0'})
  const page=await request<{dati:Cliente[];altre:boolean}>('/api/clienti?'+params)
  return {items:page.dati.map(c=>({id:c.id,code:c.codice_cliente,name:c.ragione_sociale,detail:c.citta})),more:page.altre}
 }
}
