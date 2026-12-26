import {useEffect,useState} from 'react'
type Request=<T>(path:string,init?:RequestInit)=>Promise<T>
export function useRead<T>(request:Request,path:string){
 const [state,setState]=useState<{path:string;data?:T;error?:string}>({path:''})
 useEffect(()=>{let active=true;void request<T>(path).then(data=>{if(active)setState({path,data})}).catch(e=>{if(active)setState({path,error:e instanceof Error?e.message:'Consultazione non disponibile'})});return()=>{active=false}},[path,request])
 return state.path===path?state:{path}
}
