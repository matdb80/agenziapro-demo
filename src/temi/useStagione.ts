import {useEffect,useState} from 'react'
import {stagione} from '../lib/aspetto'

export function useStagione() {
 const [oggi,imposta]=useState(()=>stagione())
 useEffect(()=>{
   function aggiorna(){imposta(stagione())}
   const timer=window.setInterval(aggiorna,60000)
   document.addEventListener('visibilitychange',aggiorna)
   return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',aggiorna)}
 },[])
 return oggi
}
