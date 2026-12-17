export type Ditta={id:string;nome:string;scrivi_clienti:boolean}
export type RequestApp=<T>(path:string,init?:RequestInit)=>Promise<T>
export type Allegato={filename:string;content:string}
export type Scelta={file:File;mandanti:string[]|null|undefined}
export const size=(n:number)=>Math.ceil(n/1024).toLocaleString('it-IT')+' KB'
export const urlRepo=(mandante:string)=>'/api/repository?mandante='+encodeURIComponent(mandante)
export const postRepo=(o:unknown):RequestInit=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(o)})
export function controlla(files:File[]){
 if(!files.length||files.length>8||files.some(f=>!f.size||f.name.length>160||!/[.](pdf|xls|xlsx)$/i.test(f.name))||files.reduce((t,f)=>t+f.size,0)>10485760)
   throw Error('Seleziona da 1 a 8 file PDF o Excel, fino a 10 MB in totale. Nomi fino a 160 caratteri.')
}
export function read(f:File):Promise<{filename:string;content:string}>{
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onload=()=>resolve({filename:f.name,content:String(reader.result).split(',')[1]})
  reader.onerror=()=>reject(Error('Impossibile leggere '+f.name))
  reader.readAsDataURL(f)
 })
}

export async function daArchiviare(files:File[],request:RequestApp,m:string):Promise<Scelta[]>{
 controlla(files)
 const impronte=await Promise.all(files.map(async f=>{
  const digest=await crypto.subtle.digest('SHA-256',await f.arrayBuffer())
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
 }))
 if(new Set(impronte).size!==files.length)throw Error('Lo stesso file è allegato più volte. Rimuovi il duplicato.')
 const {presenti}=await request<{presenti:string[]}>(urlRepo(m),postRepo({impronte}))
 return files.filter((_,i)=>!presenti.includes(impronte[i])).map(file=>({file,mandanti:undefined}))
}
export async function archivia(scelte:Scelta[],request:RequestApp,m:string){
 const daSalvare=scelte.filter(s=>s.mandanti?.length)
 controlla(daSalvare.map(s=>s.file))
 const documenti=await Promise.all(daSalvare.map(async s=>({file:await read(s.file),mandanti:s.mandanti})))
 const {aggiunte}=await request<{aggiunte:number}>(urlRepo(m),postRepo({documenti}))
 return aggiunte?'Repository aggiornato · nuove assegnazioni: '+aggiunte+'.':'File già presenti nelle cartelle scelte.'
}
