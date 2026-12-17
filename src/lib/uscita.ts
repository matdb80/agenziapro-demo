import {createContext,useContext,useLayoutEffect,type RefObject} from 'react'
export type Modifica={nome:string;occupato:boolean;nota?:string;salva:(esci:()=>void)=>void;scarta?:()=>void}
export const Uscita=createContext<RefObject<Modifica|null>|null>(null)
export function useUscita(editor:Modifica|null){
 const editorRef=useContext(Uscita)
 useLayoutEffect(()=>{
  if(!editorRef||!editor)return
  editorRef.current=editor
  return()=>{if(editorRef.current===editor)editorRef.current=null}
 },[editor,editorRef])
}
